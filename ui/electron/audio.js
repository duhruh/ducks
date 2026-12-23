const { net } = require("electron");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { logger } = require("./logger");

const PROTOCOL_NAME = "audio";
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
