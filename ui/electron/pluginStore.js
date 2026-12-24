const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");

let app = null;
let shell = null;
try {
  const electron = require("electron");
  if (electron && typeof electron === "object") {
    app = electron.app || null;
    shell = electron.shell || null;
  }
} catch {
  app = null;
  shell = null;
}

const { logger } = require("./logger");
const { getUserVst3Root, resolveDefaultEnginePaths } = require("./spawner");
const { extractZipBuffer, findVst3Bundles } = require("./zipExtract");

const DEFAULT_REGISTRY_URL =
  "https://open-audio-stack.github.io/open-audio-stack-registry/plugins/index.json";
const CATALOG_CACHE_TTL_MS = 15 * 60 * 1000;
const CATALOG_FETCH_TIMEOUT_MS = 15000;
const PROBE_TIMEOUT_MS = 15000;

function getManagedVst3Dir(vst3Root = getUserVst3Root()) {
  return vst3Root ? path.join(vst3Root, "Ducks") : "";
}

function getManifestPath() {
  const userData =
    app && typeof app.getPath === "function" ? app.getPath("userData") : "";
  return userData ? path.join(userData, "plugin-store-installed.json") : "";
}

function getCatalogCachePath() {
  const userData =
    app && typeof app.getPath === "function" ? app.getPath("userData") : "";
  return userData ? path.join(userData, "plugin-store-catalog.json") : "";
}

function sanitizeSlug(slug) {
  return String(slug || "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "__")
    .replace(/^\.+/, "");
}

function isFileLockError(err) {
  const code = err?.code;
  return code === "EBUSY" || code === "EPERM" || code === "EACCES";
}

function assertHttpsUrl(url, label = "URL") {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Invalid ${label}: ${String(url)}`);
  }
  if (parsed.protocol !== "https:") {
    throw new Error(`Refusing non-HTTPS ${label}: ${parsed.protocol}`);
  }
  return parsed.toString();
}

function matchesWinX64Vst3(fileEntry) {
  if (!fileEntry || typeof fileEntry !== "object") {
    return false;
  }
  const systems = Array.isArray(fileEntry.systems) ? fileEntry.systems : [];
  const hasWin = systems.some((sys) => {
    if (typeof sys === "string") {
      return sys.toLowerCase() === "win";
    }
    return sys && typeof sys.type === "string" && sys.type.toLowerCase() === "win";
  });
  if (!hasWin) {
    return false;
  }

  const archs = Array.isArray(fileEntry.architectures) ? fileEntry.architectures : [];
  const hasX64 = archs.some((a) => String(a).toLowerCase() === "x64");
  if (!hasX64) {
    return false;
  }

  const contains = Array.isArray(fileEntry.contains) ? fileEntry.contains : [];
  return contains.some((c) => String(c).toLowerCase() === "vst3");
}

function isZipUrl(url) {
  if (!url || typeof url !== "string") {
    return false;
  }
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    return pathname.endsWith(".zip");
  } catch {
    return url.toLowerCase().split("?")[0].endsWith(".zip");
  }
}

function parseOpenAudioStackCatalog(rawJson) {
  if (!rawJson || typeof rawJson !== "object") {
    return [];
  }

  const plugins = [];
  for (const [slug, entry] of Object.entries(rawJson)) {
    if (!entry || typeof entry !== "object") {
      continue;
    }
    const versionKey = entry.version;
    const versionData =
      versionKey && entry.versions && typeof entry.versions === "object"
        ? entry.versions[versionKey]
        : null;
    if (!versionData || typeof versionData !== "object") {
      continue;
    }

    const files = Array.isArray(versionData.files) ? versionData.files : [];
    const matchingFiles = files.filter(matchesWinX64Vst3);
    if (matchingFiles.length === 0) {
      continue;
    }

    const zipArchive = matchingFiles.find(
      (f) => f.type === "archive" && isZipUrl(f.url) && String(f.url).startsWith("https://")
    );
    const chosen =
      zipArchive ||
      matchingFiles.find((f) => f.url && String(f.url).startsWith("https://"));
    if (!chosen) {
      continue;
    }

    const installMethod = zipArchive ? "archive" : "external";
    const tags = Array.isArray(versionData.tags)
      ? versionData.tags.map((t) => String(t)).filter(Boolean)
      : [];

    plugins.push({
      slug,
      name: String(versionData.name || slug),
      author: String(versionData.author || ""),
      version: String(versionKey || ""),
      description: String(versionData.description || ""),
      license: String(versionData.license || ""),
      type: String(versionData.type || "other").toLowerCase(),
      tags,
      url: typeof versionData.url === "string" ? versionData.url : "",
      image: typeof versionData.image === "string" ? versionData.image : "",
      date: typeof versionData.date === "string" ? versionData.date : "",
      changes: typeof versionData.changes === "string" ? versionData.changes : "",
      downloads: Number(entry.downloads ?? versionData.downloads ?? 0) || 0,
      verified: Boolean(versionData.verified),
      installMethod,
      downloadUrl: String(chosen.url),
      sha256: typeof chosen.sha256 === "string" ? chosen.sha256.toLowerCase() : "",
      size: Number(chosen.size ?? 0) || 0,
    });
  }

  plugins.sort((a, b) => {
    if (b.downloads !== a.downloads) {
      return b.downloads - a.downloads;
    }
    return a.name.localeCompare(b.name);
  });

  return plugins;
}

function defaultProbePlugin(bundlePath) {
  const { exe } = resolveDefaultEnginePaths();
  if (!exe || !fs.existsSync(exe)) {
    logger.warn("Audio engine binary not found; skipping out-of-process VST3 probe", {
      bundlePath,
    });
    return Promise.resolve({ ok: true, skipped: true });
  }

  return new Promise((resolve) => {
    execFile(
      exe,
      [`--probe-plugin=${bundlePath}`],
      { timeout: PROBE_TIMEOUT_MS, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          resolve({
            ok: false,
            error:
              (stderr && stderr.trim()) ||
              (stdout && stdout.trim()) ||
              error.message ||
              "Probe process failed",
          });
          return;
        }
        resolve({ ok: true, skipped: false });
      }
    );
  });
}

function copyEntryRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.cpSync(src, dest, { recursive: true, force: true });
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

class DucksPluginStore {
  constructor(deps = {}) {
    const vst3Root = deps.vst3Root ?? getUserVst3Root();
    this.deps = {
      fetchImpl: deps.fetchImpl ?? ((url, opts) => fetch(url, opts)),
      vst3Root,
      managedDir: deps.managedDir ?? getManagedVst3Dir(vst3Root),
      manifestPath: deps.manifestPath ?? getManifestPath(),
      catalogCachePath: deps.catalogCachePath ?? getCatalogCachePath(),
      probePlugin: deps.probePlugin ?? defaultProbePlugin,
      openPath: deps.openPath ?? ((target) => (shell ? shell.openPath(target) : Promise.resolve(""))),
      openExternal:
        deps.openExternal ??
        ((url) => (shell ? shell.openExternal(url) : Promise.resolve())),
      registryUrl: deps.registryUrl ?? DEFAULT_REGISTRY_URL,
      now: deps.now ?? (() => Date.now()),
    };

    this.catalog = null;
    this.catalogFetchedAt = 0;
    this.activeInstalls = new Set();
    this.listeners = new Set();
  }

  onProgress(listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emitProgress(event) {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        logger.error("Error in pluginStore progress listener", {
          error: err?.message || String(err),
        });
      }
    }
  }

  readManifest() {
    if (!this.deps.manifestPath || !fs.existsSync(this.deps.manifestPath)) {
      return {};
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.deps.manifestPath, "utf8"));
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : {};
    } catch (err) {
      logger.warn("Failed to read plugin store manifest", {
        error: err?.message || String(err),
      });
      return {};
    }
  }

  writeManifest(manifest) {
    if (!this.deps.manifestPath) {
      return;
    }
    fs.mkdirSync(path.dirname(this.deps.manifestPath), { recursive: true });
    fs.writeFileSync(
      this.deps.manifestPath,
      `${JSON.stringify(manifest, null, 2)}\n`,
      "utf8"
    );
  }

  getInstalled() {
    const manifest = this.readManifest();
    const valid = {};
    let dirty = false;

    for (const [slug, record] of Object.entries(manifest)) {
      if (!record || typeof record !== "object" || !record.installDir) {
        dirty = true;
        continue;
      }
      if (!fs.existsSync(record.installDir)) {
        dirty = true;
        continue;
      }
      valid[slug] = record;
    }

    if (dirty) {
      this.writeManifest(valid);
    }
    return valid;
  }

  readCatalogCache() {
    if (!this.deps.catalogCachePath || !fs.existsSync(this.deps.catalogCachePath)) {
      return null;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.deps.catalogCachePath, "utf8"));
      if (parsed && Array.isArray(parsed.plugins)) {
        return parsed;
      }
    } catch (err) {
      logger.warn("Failed to read cached plugin catalog", {
        error: err?.message || String(err),
      });
    }
    return null;
  }

  writeCatalogCache(plugins, fetchedAt) {
    if (!this.deps.catalogCachePath) {
      return;
    }
    try {
      fs.mkdirSync(path.dirname(this.deps.catalogCachePath), { recursive: true });
      fs.writeFileSync(
        this.deps.catalogCachePath,
        JSON.stringify({ fetchedAt, plugins }),
        "utf8"
      );
    } catch (err) {
      logger.warn("Failed to cache plugin catalog", {
        error: err?.message || String(err),
      });
    }
  }

  async fetchCatalog({ forceRefresh = false } = {}) {
    const now = this.deps.now();
    const installed = this.getInstalled();

    if (
      !forceRefresh &&
      this.catalog &&
      now - this.catalogFetchedAt < CATALOG_CACHE_TTL_MS
    ) {
      return {
        plugins: this.catalog,
        installed,
        fetchedAt: this.catalogFetchedAt,
        fromCache: true,
        managedDir: this.deps.managedDir,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CATALOG_FETCH_TIMEOUT_MS);

    try {
      const res = await this.deps.fetchImpl(this.deps.registryUrl, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      if (!res || !res.ok) {
        throw new Error(`Registry request failed (${res?.status ?? "unknown"})`);
      }
      const rawJson = await res.json();
      const plugins = parseOpenAudioStackCatalog(rawJson);
      this.catalog = plugins;
      this.catalogFetchedAt = now;
      this.writeCatalogCache(plugins, now);
      return {
        plugins,
        installed,
        fetchedAt: now,
        fromCache: false,
        managedDir: this.deps.managedDir,
      };
    } catch (err) {
      const message = err?.message || String(err);
      logger.warn("Failed to fetch Open Audio Stack catalog", { error: message });
      const cached = this.readCatalogCache();
      if (cached) {
        this.catalog = cached.plugins;
        this.catalogFetchedAt = cached.fetchedAt || now;
        return {
          plugins: cached.plugins,
          installed,
          fetchedAt: this.catalogFetchedAt,
          fromCache: true,
          warning: `Using cached catalog (${message})`,
          managedDir: this.deps.managedDir,
        };
      }
      throw new Error(`Could not load plugin catalog: ${message}`);
    } finally {
      clearTimeout(timer);
    }
  }

  async downloadArchiveWithHash(plugin) {
    const safeUrl = assertHttpsUrl(plugin.downloadUrl, "download URL");
    const res = await this.deps.fetchImpl(safeUrl, { redirect: "follow" });
    if (!res || !res.ok) {
      throw new Error(`Download failed (${res?.status ?? "unknown"})`);
    }

    const contentLengthHeader = res.headers?.get ? res.headers.get("content-length") : null;
    const totalBytes = Number(contentLengthHeader) || plugin.size || 0;
    const hash = crypto.createHash("sha256");
    const chunks = [];
    let received = 0;

    if (res.body && typeof res.body.getReader === "function") {
      const reader = res.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        const buf = Buffer.from(value);
        chunks.push(buf);
        hash.update(buf);
        received += buf.length;
        const progress = totalBytes > 0 ? Math.min(99, Math.round((received / totalBytes) * 100)) : 50;
        this.emitProgress({
          slug: plugin.slug,
          phase: "downloading",
          progress,
          message: `Downloading ${plugin.name}...`,
        });
      }
    } else {
      const arrayBuf = await res.arrayBuffer();
      const buf = Buffer.from(arrayBuf);
      chunks.push(buf);
      hash.update(buf);
      received = buf.length;
      this.emitProgress({
        slug: plugin.slug,
        phase: "downloading",
        progress: 100,
        message: `Downloading ${plugin.name}...`,
      });
    }

    return {
      buffer: Buffer.concat(chunks),
      sha256: hash.digest("hex").toLowerCase(),
      size: received,
    };
  }

  async installPlugin(slug) {
    if (!slug || typeof slug !== "string") {
      throw new Error("Plugin slug is required");
    }
    if (this.activeInstalls.has(slug)) {
      throw new Error(`Install already in progress for ${slug}`);
    }
    if (!this.deps.managedDir) {
      throw new Error("Could not determine per-user VST3 install directory");
    }

    this.activeInstalls.add(slug);
    let stagingDir = null;

    try {
      if (!this.catalog) {
        await this.fetchCatalog();
      }
      const plugin = (this.catalog || []).find((p) => p.slug === slug);
      if (!plugin) {
        throw new Error(`Plugin not found in catalog: ${slug}`);
      }
      if (plugin.installMethod !== "archive") {
        throw new Error(`${plugin.name} requires a manual installer download`);
      }
      if (!plugin.sha256) {
        throw new Error(
          `Refusing to install ${plugin.name}: registry entry is missing SHA-256 checksum`
        );
      }

      this.emitProgress({
        slug,
        phase: "downloading",
        progress: 0,
        message: `Downloading ${plugin.name}...`,
      });
      const downloaded = await this.downloadArchiveWithHash(plugin);

      this.emitProgress({
        slug,
        phase: "verifying",
        progress: 100,
        message: "Verifying SHA-256 checksum...",
      });
      if (downloaded.sha256 !== plugin.sha256) {
        throw new Error(
          `SHA-256 mismatch for ${plugin.name}: expected ${plugin.sha256}, got ${downloaded.sha256}`
        );
      }

      this.emitProgress({
        slug,
        phase: "extracting",
        progress: 100,
        message: "Extracting VST3 bundle...",
      });
      stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), "ducks-vst3-"));
      extractZipBuffer(downloaded.buffer, stagingDir);

      const bundles = findVst3Bundles(stagingDir);
      if (bundles.length === 0) {
        throw new Error(`Archive for ${plugin.name} did not contain any .vst3 bundle`);
      }

      this.emitProgress({
        slug,
        phase: "probing",
        progress: 100,
        message: `Validating ${bundles.length} VST3 bundle(s)...`,
      });
      for (const bundlePath of bundles) {
        const probeResult = await this.deps.probePlugin(bundlePath);
        if (!probeResult || !probeResult.ok) {
          throw new Error(
            `Plugin failed validation probe and was not installed${
              probeResult?.error ? `: ${probeResult.error}` : ""
            }`
          );
        }
      }

      this.emitProgress({
        slug,
        phase: "installing",
        progress: 100,
        message: `Installing ${plugin.name}...`,
      });
      const resolvedManagedRoot = path.resolve(this.deps.managedDir);
      const installDir = path.resolve(resolvedManagedRoot, sanitizeSlug(slug));
      if (!installDir.startsWith(resolvedManagedRoot + path.sep)) {
        throw new Error("Invalid install target directory");
      }

      fs.mkdirSync(resolvedManagedRoot, { recursive: true });
      try {
        if (fs.existsSync(installDir)) {
          fs.rmSync(installDir, { recursive: true, force: true });
        }
        fs.mkdirSync(installDir, { recursive: true });
      } catch (err) {
        if (isFileLockError(err)) {
          throw new Error(
            "Plugin files are currently in use by the audio engine. Stop the running graph or engine and try again."
          );
        }
        throw err;
      }

      const installedBundles = [];
      try {
        for (const bundlePath of bundles) {
          const destPath = path.join(installDir, path.basename(bundlePath));
          copyEntryRecursive(bundlePath, destPath);
          installedBundles.push(destPath);
        }
      } catch (err) {
        if (isFileLockError(err)) {
          throw new Error(
            "Plugin files are currently in use by the audio engine. Stop the running graph or engine and try again."
          );
        }
        throw err;
      }

      const manifest = this.readManifest();
      const record = {
        slug: plugin.slug,
        name: plugin.name,
        version: plugin.version,
        installedAt: new Date(this.deps.now()).toISOString(),
        installDir,
        bundlePaths: installedBundles,
      };
      manifest[slug] = record;
      this.writeManifest(manifest);

      this.emitProgress({
        slug,
        phase: "installed",
        progress: 100,
        message: `Installed ${plugin.name} v${plugin.version}`,
      });

      return record;
    } catch (err) {
      const errorMsg = err?.message || String(err);
      this.emitProgress({
        slug,
        phase: "error",
        message: errorMsg,
        error: errorMsg,
      });
      throw err;
    } finally {
      this.activeInstalls.delete(slug);
      if (stagingDir && fs.existsSync(stagingDir)) {
        try {
          fs.rmSync(stagingDir, { recursive: true, force: true });
        } catch (cleanupErr) {
          logger.warn("Failed to remove temporary plugin staging directory", {
            stagingDir,
            error: cleanupErr?.message || String(cleanupErr),
          });
        }
      }
    }
  }

  uninstallPlugin(slug) {
    if (!slug || typeof slug !== "string") {
      throw new Error("Plugin slug is required");
    }
    const manifest = this.readManifest();
    const record = manifest[slug];
    if (!record) {
      return this.getInstalled();
    }

    const resolvedManagedRoot = path.resolve(this.deps.managedDir);
    const targetDir = path.resolve(record.installDir);
    if (!targetDir.startsWith(resolvedManagedRoot + path.sep)) {
      throw new Error("Refusing to remove directory outside managed VST3 folder");
    }

    this.emitProgress({
      slug,
      phase: "uninstalling",
      message: `Removing ${record.name || slug}...`,
    });

    try {
      if (fs.existsSync(targetDir)) {
        fs.rmSync(targetDir, { recursive: true, force: true });
      }
    } catch (err) {
      if (isFileLockError(err)) {
        const msg =
          "Plugin files are currently in use by the audio engine. Stop the running graph or engine and try again.";
        this.emitProgress({ slug, phase: "error", message: msg, error: msg });
        throw new Error(msg);
      }
      this.emitProgress({
        slug,
        phase: "error",
        message: err?.message || String(err),
        error: err?.message || String(err),
      });
      throw err;
    }

    delete manifest[slug];
    this.writeManifest(manifest);
    return manifest;
  }

  async openPluginsFolder() {
    if (!this.deps.managedDir) {
      return "";
    }
    fs.mkdirSync(this.deps.managedDir, { recursive: true });
    return this.deps.openPath(this.deps.managedDir);
  }

  async openExternal(url) {
    const safeUrl = assertHttpsUrl(url, "external URL");
    await this.deps.openExternal(safeUrl);
    return { ok: true };
  }
}

module.exports = {
  DEFAULT_REGISTRY_URL,
  CATALOG_CACHE_TTL_MS,
  DucksPluginStore,
  getManagedVst3Dir,
  getUserVst3Root,
  parseOpenAudioStackCatalog,
  sanitizeSlug,
};
