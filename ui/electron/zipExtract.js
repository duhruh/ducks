const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const EOCD_SIGNATURE = 0x06054b50;
const CD_SIGNATURE = 0x02014b50;
const LFH_SIGNATURE = 0x04034b50;

const DEFAULT_MAX_TOTAL_BYTES = 512 * 1024 * 1024; // 512 MB
const DEFAULT_MAX_FILES = 5000;

function findEocdOffset(buffer) {
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let offset = buffer.length - 22; offset >= minOffset; offset--) {
    if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) {
      return offset;
    }
  }
  return -1;
}

function validateEntryPath(rawName, resolvedDestDir) {
  if (!rawName || typeof rawName !== "string") {
    throw new Error("Invalid ZIP entry name");
  }
  if (rawName.includes("\0")) {
    throw new Error(`Refusing ZIP entry with NUL byte: ${rawName}`);
  }
  const normalized = rawName.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized)) {
    throw new Error(`Refusing absolute ZIP entry path: ${rawName}`);
  }
  const segments = normalized.split("/");
  if (segments.some((seg) => seg === "..")) {
    throw new Error(`Refusing path-traversal ZIP entry: ${rawName}`);
  }

  const targetPath = path.resolve(resolvedDestDir, normalized);
  const destPrefix = resolvedDestDir.endsWith(path.sep)
    ? resolvedDestDir
    : resolvedDestDir + path.sep;
  if (targetPath !== resolvedDestDir && !targetPath.startsWith(destPrefix)) {
    throw new Error(`Refusing ZIP entry escaping destination: ${rawName}`);
  }

  return {
    normalized,
    isDirectory: normalized.endsWith("/"),
    targetPath,
  };
}

function extractZipBuffer(zipBuffer, destDir, options = {}) {
  if (!Buffer.isBuffer(zipBuffer)) {
    throw new Error("zipBuffer must be a Node.js Buffer");
  }
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES;
  const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;

  const resolvedDestDir = path.resolve(destDir);
  fs.mkdirSync(resolvedDestDir, { recursive: true });

  const eocdOffset = findEocdOffset(zipBuffer);
  if (eocdOffset < 0) {
    throw new Error("Invalid ZIP archive: End of Central Directory record not found");
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const cdSize = zipBuffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries === 0xffff || cdOffset === 0xffffffff) {
    throw new Error("ZIP64 archives are not supported");
  }
  if (totalEntries > maxFiles) {
    throw new Error(`ZIP archive exceeds maximum entry count (${totalEntries} > ${maxFiles})`);
  }
  if (cdOffset + cdSize > zipBuffer.length) {
    throw new Error("Invalid ZIP archive: central directory exceeds buffer bounds");
  }

  const extractedPaths = [];
  let totalWritten = 0;
  let cursor = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > zipBuffer.length || zipBuffer.readUInt32LE(cursor) !== CD_SIGNATURE) {
      throw new Error("Invalid ZIP archive: corrupted central directory header");
    }

    const compressionMethod = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(cursor + 24);
    const fileNameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const externalAttrs = zipBuffer.readUInt32LE(cursor + 38);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);

    const fileNameStart = cursor + 46;
    const fileNameEnd = fileNameStart + fileNameLen;
    if (fileNameEnd > zipBuffer.length) {
      throw new Error("Invalid ZIP archive: entry filename exceeds buffer bounds");
    }

    const rawName = zipBuffer.toString("utf8", fileNameStart, fileNameEnd);
    cursor = fileNameEnd + extraLen + commentLen;

    const { isDirectory, targetPath } = validateEntryPath(rawName, resolvedDestDir);

    // Reject symlinks stored in Unix external attributes (S_IFLNK = 0o120000).
    const unixMode = (externalAttrs >>> 16) & 0o170000;
    if (unixMode === 0o120000) {
      throw new Error(`Refusing symlink entry in ZIP archive: ${rawName}`);
    }

    if (isDirectory) {
      fs.mkdirSync(targetPath, { recursive: true });
      continue;
    }

    if (uncompressedSize > maxTotalBytes || totalWritten + uncompressedSize > maxTotalBytes) {
      throw new Error(
        `ZIP archive exceeds maximum uncompressed size limit (${maxTotalBytes} bytes)`
      );
    }

    if (
      localHeaderOffset + 30 > zipBuffer.length ||
      zipBuffer.readUInt32LE(localHeaderOffset) !== LFH_SIGNATURE
    ) {
      throw new Error(`Invalid ZIP archive: corrupted local file header for ${rawName}`);
    }

    const lfhNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const lfhExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuffer.length) {
      throw new Error(`Invalid ZIP archive: entry data exceeds buffer bounds for ${rawName}`);
    }

    const compressedData = zipBuffer.subarray(dataStart, dataEnd);
    let content;
    if (compressionMethod === 0) {
      content = compressedData;
    } else if (compressionMethod === 8) {
      const remainingBudget = maxTotalBytes - totalWritten;
      content = zlib.inflateRawSync(compressedData, { maxOutputLength: remainingBudget });
    } else {
      throw new Error(
        `Unsupported ZIP compression method ${compressionMethod} for entry ${rawName}`
      );
    }

    totalWritten += content.length;
    if (totalWritten > maxTotalBytes) {
      throw new Error(
        `ZIP archive exceeds maximum uncompressed size limit (${maxTotalBytes} bytes)`
      );
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, content);
    extractedPaths.push(targetPath);
  }

  return extractedPaths;
}

function findVst3Bundles(rootDir) {
  const bundles = [];
  if (!rootDir || !fs.existsSync(rootDir)) {
    return bundles;
  }

  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const isVst3 = entry.name.toLowerCase().endsWith(".vst3");
      if (entry.isDirectory()) {
        if (isVst3) {
          bundles.push(fullPath);
        } else {
          walk(fullPath);
        }
      } else if (entry.isFile() && isVst3) {
        bundles.push(fullPath);
      }
    }
  };

  walk(rootDir);
  bundles.sort((a, b) => a.localeCompare(b));
  return bundles;
}

module.exports = {
  DEFAULT_MAX_TOTAL_BYTES,
  DEFAULT_MAX_FILES,
  extractZipBuffer,
  findVst3Bundles,
};
