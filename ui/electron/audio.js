const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { logger } = require("./logger");

let app = null;
let net = null;
try {
  const electron = require("electron");
  if (electron && typeof electron === "object") {
    app = electron.app || null;
    net = electron.net || null;
  }
} catch {
  app = null;
  net = null;
}

const PROTOCOL_NAME = "audio";
const BUILTIN_PREFIX = "builtin://";
const ALLOWED_EXTENSIONS = new Set([
  ".mp3",
  ".wav",
  ".ogg",
  ".oga",
  ".flac",
  ".m4a",
  ".aac",
  ".opus",
  ".webm",
]);

function getBuiltinSoundDirs() {
  const dirs = [];
  if (app?.isPackaged && process.resourcesPath) {
    dirs.push(path.join(process.resourcesPath, "sounds"));
  }
  dirs.push(path.resolve(__dirname, "../public/sounds"));
  dirs.push(path.resolve(__dirname, "../build/sounds"));
  if (app && typeof app.getAppPath === "function") {
    try {
      const appPath = app.getAppPath();
      dirs.push(path.join(appPath, "public", "sounds"));
      dirs.push(path.join(appPath, "build", "sounds"));
    } catch {
      // Ignore app.getAppPath failures in restricted contexts.
    }
  }
  return dirs;
}

function resolveBuiltinSoundPath(rawTarget) {
  if (typeof rawTarget !== "string") {
    return null;
  }
  const trimmed = rawTarget.trim();
  const filename = trimmed.startsWith(BUILTIN_PREFIX)
    ? trimmed.slice(BUILTIN_PREFIX.length)
    : trimmed;

  if (
    !filename ||
    filename.includes("\0") ||
    filename.includes("/") ||
    filename.includes("\\") ||
    filename.includes("..")
  ) {
    return null;
  }

  const ext = path.extname(filename).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return null;
  }

  for (const dir of getBuiltinSoundDirs()) {
    const candidate = path.normalize(path.resolve(dir, filename));
    const resolvedDir = path.normalize(path.resolve(dir));
    if (!candidate.startsWith(resolvedDir + path.sep)) {
      continue;
    }
    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) {
        return candidate;
      }
    } catch {
      // Try next candidate directory.
    }
  }
  return null;
}

function resolveAudioPath(rawUrl) {
  let target = "";
  try {
    const parsed = new URL(rawUrl);
    const paramPath = parsed.searchParams.get("path");
    if (paramPath) {
      target = paramPath;
    } else {
      target = decodeURIComponent(rawUrl.replace(new RegExp(`^${PROTOCOL_NAME}://`), ""));
    }
  } catch {
    target = decodeURIComponent(rawUrl.replace(new RegExp(`^${PROTOCOL_NAME}://`), ""));
  }

  if (target.startsWith(BUILTIN_PREFIX)) {
    const builtinPath = resolveBuiltinSoundPath(target);
    if (!builtinPath) {
      throw new Error(`Built-in audio file not found: ${target}`);
    }
    return builtinPath;
  }

  // Strip accidental leading slash on Windows drive paths (e.g. /C:/foo.mp3)
  if (process.platform === "win32" && /^\/[a-zA-Z]:/.test(target)) {
    target = target.slice(1);
  }

  if (!target || target.includes("\0")) {
    throw new Error("Invalid audio path");
  }

  const normalized = path.normalize(path.resolve(target));
  const ext = path.extname(normalized).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported audio file extension: ${ext}`);
  }

  const stat = fs.statSync(normalized);
  if (!stat.isFile()) {
    throw new Error("Audio target is not a file");
  }

  return normalized;
}

exports.resolveBuiltinSoundPath = resolveBuiltinSoundPath;
exports.resolveAudioPath = resolveAudioPath;

exports.AUDIO_SCHEME_PRIVILEGE = {
  scheme: PROTOCOL_NAME,
  privileges: {
    standard: false,
    secure: true,
    supportFetchAPI: true,
    stream: true,
    corsEnabled: true,
  },
};

exports.registerAudioProtocol = (protocol) => {
  protocol.handle(PROTOCOL_NAME, async (request) => {
    try {
      const filePath = resolveAudioPath(request.url);
      return await net.fetch(pathToFileURL(filePath).toString());
    } catch (error) {
      logger.error("audio.protocol failed", { url: request.url, error: error.message });
      return new Response("Audio file not accessible", { status: 404 });
    }
  });
};
