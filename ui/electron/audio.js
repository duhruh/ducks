const fs = require("fs");
const path = require("path");
const { Readable } = require("stream");
const { logger } = require("./logger");

let app = null;
try {
  const electron = require("electron");
  if (electron && typeof electron === "object") {
    app = electron.app || null;
  }
} catch {
  app = null;
}

const PROTOCOL_NAME = "audio";
const BUILTIN_PREFIX = "builtin://";
const MIME_TYPES = {
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".oga": "audio/ogg",
  ".flac": "audio/flac",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".opus": "audio/opus",
  ".webm": "audio/webm",
};
const ALLOWED_EXTENSIONS = new Set(Object.keys(MIME_TYPES));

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

function parseByteRange(rangeHeader, fileSize) {
  if (typeof rangeHeader !== "string" || !Number.isFinite(fileSize) || fileSize <= 0) {
    return null;
  }
  const match = rangeHeader.trim().match(/^bytes=(\d*)-(\d*)$/i);
  if (!match) {
    return null;
  }
  const [, startStr, endStr] = match;
  if (startStr === "" && endStr === "") {
    return null;
  }

  let start;
  let end;
  if (startStr === "") {
    const suffix = Number(endStr);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) {
      return null;
    }
    start = Math.max(0, fileSize - suffix);
    end = fileSize - 1;
  } else if (endStr === "") {
    start = Number(startStr);
    end = fileSize - 1;
  } else {
    start = Number(startStr);
    end = Number(endStr);
  }

  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    start >= fileSize ||
    start > end
  ) {
    return null;
  }

  return { start, end: Math.min(end, fileSize - 1) };
}

function createAudioResponse(filePath, request) {
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const method = (request?.method || "GET").toUpperCase();
  const rangeHeader = request?.headers?.get ? request.headers.get("range") : null;

  if (rangeHeader) {
    const range = parseByteRange(rangeHeader, fileSize);
    if (!range) {
      return new Response(null, {
        status: 416,
        headers: {
          "Content-Range": `bytes */${fileSize}`,
          "Accept-Ranges": "bytes",
        },
      });
    }
    const { start, end } = range;
    const body =
      method === "HEAD"
        ? null
        : Readable.toWeb(fs.createReadStream(filePath, { start, end }));
    return new Response(body, {
      status: 206,
      headers: {
        "Content-Type": contentType,
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(end - start + 1),
      },
    });
  }

  const body =
    method === "HEAD" ? null : Readable.toWeb(fs.createReadStream(filePath));
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Content-Length": String(fileSize),
    },
  });
}

exports.resolveBuiltinSoundPath = resolveBuiltinSoundPath;
exports.resolveAudioPath = resolveAudioPath;
exports.createAudioResponse = createAudioResponse;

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
      return createAudioResponse(filePath, request);
    } catch (error) {
      logger.error("audio.protocol failed", { url: request.url, error: error.message });
      return new Response("Audio file not accessible", { status: 404 });
    }
  });
};
