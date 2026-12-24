import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);

const { extractZipBuffer, findVst3Bundles } = require("../../electron/zipExtract.js") as {
  extractZipBuffer(
    zipBuffer: Buffer,
    destDir: string,
    options?: { maxTotalBytes?: number; maxFiles?: number }
  ): string[];
  findVst3Bundles(rootDir: string): string[];
};

interface CatalogPluginLike {
  slug: string;
  name: string;
  version: string;
  type: string;
  downloads: number;
  installMethod: "archive" | "external";
  downloadUrl: string;
  sha256: string;
}

interface InstalledRecordLike {
  slug: string;
  name: string;
  version: string;
  installDir: string;
  bundlePaths: string[];
}

interface DucksPluginStoreInstance {
  fetchCatalog(options?: { forceRefresh?: boolean }): Promise<{
    plugins: CatalogPluginLike[];
    installed: Record<string, InstalledRecordLike>;
    fromCache: boolean;
  }>;
  getInstalled(): Record<string, InstalledRecordLike>;
  installPlugin(slug: string): Promise<InstalledRecordLike>;
  uninstallPlugin(slug: string): Record<string, InstalledRecordLike>;
  openExternal(url: string): Promise<{ ok: boolean }>;
  onProgress(listener: (event: { slug: string; phase: string; message: string }) => void): () => void;
}

const { DucksPluginStore, parseOpenAudioStackCatalog } = require("../../electron/pluginStore.js") as {
  DucksPluginStore: new (deps?: Record<string, unknown>) => DucksPluginStoreInstance;
  parseOpenAudioStackCatalog(rawJson: Record<string, unknown>): CatalogPluginLike[];
};

function buildZip(entries: { name: string; content: Buffer; method?: 0 | 8 }[]): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const method = entry.method ?? 8;
    const compressed =
      method === 8 ? zlib.deflateRawSync(entry.content) : entry.content;

    const lfh = Buffer.alloc(30 + nameBuf.length);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(compressed.length, 18);
    lfh.writeUInt32LE(entry.content.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(lfh, 30);

    const cdh = Buffer.alloc(46 + nameBuf.length);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt32LE(compressed.length, 20);
    cdh.writeUInt32LE(entry.content.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt32LE(offset, 42);
    nameBuf.copy(cdh, 46);

    localChunks.push(lfh, compressed);
    centralChunks.push(cdh);
    offset += lfh.length + compressed.length;
  }

  const cdBuffer = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localChunks, cdBuffer, eocd]);
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

const tempDirs: string[] = [];
function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("zipExtract", () => {
  it("extracts nested .vst3 directory bundles and does not recurse into them", () => {
    const dest = makeTempDir("ducks-zip-ok-");
    const zip = buildZip([
      {
        name: "release/CoolEQ.vst3/Contents/x86_64-win/CoolEQ.vst3",
        content: Buffer.from("binary-payload"),
        method: 8,
      },
      {
        name: "release/README.txt",
        content: Buffer.from("hello"),
        method: 0,
      },
    ]);

    const extracted = extractZipBuffer(zip, dest);
    expect(extracted).toHaveLength(2);

    const bundles = findVst3Bundles(dest);
    expect(bundles).toHaveLength(1);
    expect(path.basename(bundles[0])).toBe("CoolEQ.vst3");
    expect(fs.statSync(bundles[0]).isDirectory()).toBe(true);
  });

  it("rejects path traversal, absolute paths, and size-limit violations", () => {
    const dest = makeTempDir("ducks-zip-sec-");

    const traversalZip = buildZip([
      { name: "../escape.dll", content: Buffer.from("bad") },
    ]);
    expect(() => extractZipBuffer(traversalZip, dest)).toThrow(/traversal/i);

    const absZip = buildZip([
      { name: "C:/Windows/evil.dll", content: Buffer.from("bad") },
    ]);
    expect(() => extractZipBuffer(absZip, dest)).toThrow(/absolute/i);

    const bigZip = buildZip([
      { name: "big.bin", content: Buffer.alloc(1024, 65) },
    ]);
    expect(() => extractZipBuffer(bigZip, dest, { maxTotalBytes: 128 })).toThrow(/size limit/i);
  });
});

describe("DucksPluginStore", () => {
  it("filters Open Audio Stack catalog to win x64 vst3 and sorts by downloads", () => {
    const raw = {
      "vendor/mac-only": {
        version: "1.0.0",
        downloads: 9999,
        versions: {
          "1.0.0": {
            name: "Mac Only",
            type: "effect",
            files: [
              {
                systems: [{ type: "mac" }],
                architectures: ["x64"],
                contains: ["vst3"],
                type: "installer",
                url: "https://example.com/mac.dmg",
              },
            ],
          },
        },
      },
      "vendor/installer-fx": {
        version: "2.0.0",
        downloads: 500,
        versions: {
          "2.0.0": {
            name: "Installer FX",
            type: "effect",
            files: [
              {
                systems: [{ type: "win" }],
                architectures: ["x64"],
                contains: ["vst3"],
                type: "installer",
                url: "https://github.com/example/setup.exe",
                sha256: "abc",
                size: 1234,
              },
            ],
          },
        },
      },
      "vendor/zip-synth": {
        version: "1.2.0",
        downloads: 1200,
        versions: {
          "1.2.0": {
            name: "Zip Synth",
            type: "instrument",
            files: [
              {
                systems: [{ type: "win" }],
                architectures: ["x64"],
                contains: ["vst3"],
                type: "archive",
                url: "https://github.com/example/synth.zip",
                sha256: "DEF",
                size: 5678,
              },
            ],
          },
        },
      },
    };

    const parsed = parseOpenAudioStackCatalog(raw);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].slug).toBe("vendor/zip-synth");
    expect(parsed[0].installMethod).toBe("archive");
    expect(parsed[0].sha256).toBe("def");
    expect(parsed[1].slug).toBe("vendor/installer-fx");
    expect(parsed[1].installMethod).toBe("external");
  });

  it("downloads, verifies sha256, probes, installs, and uninstalls a plugin", async () => {
    const root = makeTempDir("ducks-store-");
    const managedDir = path.join(root, "VST3", "Ducks");
    const manifestPath = path.join(root, "installed.json");
    const catalogCachePath = path.join(root, "catalog.json");

    const zipBuf = buildZip([
      {
        name: "MyVerb.vst3/Contents/x86_64-win/MyVerb.vst3",
        content: Buffer.from("fake-vst3-binary"),
      },
    ]);
    const expectedHash = sha256Hex(zipBuf);

    const catalogJson = {
      "acme/myverb": {
        version: "1.0.0",
        downloads: 42,
        versions: {
          "1.0.0": {
            name: "MyVerb",
            author: "Acme",
            type: "effect",
            files: [
              {
                systems: [{ type: "win" }],
                architectures: ["x64"],
                contains: ["vst3"],
                type: "archive",
                url: "https://github.com/acme/myverb/releases/download/v1.0.0/MyVerb.zip",
                sha256: expectedHash,
                size: zipBuf.length,
              },
            ],
          },
        },
      },
    };

    const probePlugin = vi.fn(async () => ({ ok: true, skipped: false }));
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith("index.json")) {
        return { ok: true, json: async () => catalogJson };
      }
      return {
        ok: true,
        headers: { get: () => String(zipBuf.length) },
        arrayBuffer: async () => zipBuf,
      };
    });

    const store = new DucksPluginStore({
      fetchImpl,
      vst3Root: path.join(root, "VST3"),
      managedDir,
      manifestPath,
      catalogCachePath,
      probePlugin,
      openExternal: vi.fn(async () => {}),
    });

    const events: string[] = [];
    store.onProgress((e) => events.push(e.phase));

    const record = await store.installPlugin("acme/myverb");
    expect(probePlugin).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(record.installDir)).toBe(true);
    expect(record.bundlePaths).toHaveLength(1);
    expect(fs.existsSync(record.bundlePaths[0])).toBe(true);
    expect(store.getInstalled()["acme/myverb"]).toBeDefined();
    expect(events).toEqual([
      "downloading",
      "downloading",
      "verifying",
      "extracting",
      "probing",
      "installing",
      "installed",
    ]);

    const afterUninstall = store.uninstallPlugin("acme/myverb");
    expect(afterUninstall["acme/myverb"]).toBeUndefined();
    expect(fs.existsSync(record.installDir)).toBe(false);
  });

  it("rejects mismatched SHA-256 checksums and failed probes without installing", async () => {
    const root = makeTempDir("ducks-store-fail-");
    const managedDir = path.join(root, "VST3", "Ducks");
    const manifestPath = path.join(root, "installed.json");

    const zipBuf = buildZip([
      {
        name: "Bad.vst3/Contents/x86_64-win/Bad.vst3",
        content: Buffer.from("bad-binary"),
      },
    ]);
    const validHash = sha256Hex(zipBuf);

    const makeCatalog = (hash: string) => ({
      "acme/bad": {
        version: "1.0.0",
        downloads: 1,
        versions: {
          "1.0.0": {
            name: "BadPlugin",
            type: "effect",
            files: [
              {
                systems: [{ type: "win" }],
                architectures: ["x64"],
                contains: ["vst3"],
                type: "archive",
                url: "https://github.com/acme/bad/releases/download/v1.0.0/Bad.zip",
                sha256: hash,
                size: zipBuf.length,
              },
            ],
          },
        },
      },
    });

    const probeFail = vi.fn(async () => ({ ok: false, error: "crash exit 0xC0000005" }));

    // 1. Mismatched SHA-256
    const badHashStore = new DucksPluginStore({
      fetchImpl: async (url: string) =>
        url.endsWith("index.json")
          ? { ok: true, json: async () => makeCatalog("0000deadbeef") }
          : { ok: true, headers: { get: () => String(zipBuf.length) }, arrayBuffer: async () => zipBuf },
      vst3Root: path.join(root, "VST3"),
      managedDir,
      manifestPath,
      catalogCachePath: path.join(root, "c1.json"),
      probePlugin: probeFail,
    });
    await expect(badHashStore.installPlugin("acme/bad")).rejects.toThrow(/SHA-256 mismatch/i);
    expect(probeFail).not.toHaveBeenCalled();
    expect(badHashStore.getInstalled()).toEqual({});

    // 2. Valid SHA-256, failed probe
    const badProbeStore = new DucksPluginStore({
      fetchImpl: async (url: string) =>
        url.endsWith("index.json")
          ? { ok: true, json: async () => makeCatalog(validHash) }
          : { ok: true, headers: { get: () => String(zipBuf.length) }, arrayBuffer: async () => zipBuf },
      vst3Root: path.join(root, "VST3"),
      managedDir,
      manifestPath,
      catalogCachePath: path.join(root, "c2.json"),
      probePlugin: probeFail,
    });
    await expect(badProbeStore.installPlugin("acme/bad")).rejects.toThrow(/validation probe/i);
    expect(probeFail).toHaveBeenCalledTimes(1);
    expect(badProbeStore.getInstalled()).toEqual({});
    expect(fs.existsSync(path.join(managedDir, "acme__bad"))).toBe(false);
  });

  it("only permits https:// URLs in openExternal", async () => {
    const openExternalMock = vi.fn(async () => {});
    const store = new DucksPluginStore({
      managedDir: makeTempDir("ducks-ext-"),
      openExternal: openExternalMock,
    });

    await store.openExternal("https://github.com/duhruh/ducks");
    expect(openExternalMock).toHaveBeenCalledWith("https://github.com/duhruh/ducks");

    await expect(store.openExternal("http://example.com")).rejects.toThrow(/non-HTTPS/i);
    await expect(store.openExternal("file:///C:/Windows/System32")).rejects.toThrow(/non-HTTPS/i);
    await expect(store.openExternal("javascript:alert(1)")).rejects.toThrow(/non-HTTPS/i);
  });
});
