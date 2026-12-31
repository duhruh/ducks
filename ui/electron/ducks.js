const grpc = require("@grpc/grpc-js");
const protoLoader = require("@grpc/proto-loader");
const fs = require("fs");
const path = require("path");
const { ipcMain, app } = require("electron");
const { resolveBuiltinSoundPath } = require("./audio");
const { logger } = require("./logger");

function resolveProtoPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "proto", "audio.proto");
  }
  const candidates = [
    path.resolve(__dirname, "proto/audio.proto"),
    path.resolve(app.getAppPath(), "../audio/proto/v1/audio/audio.proto"),
    path.resolve(__dirname, "../../audio/proto/v1/audio/audio.proto"),
  ];
  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
}

function serializeError(error) {
  if (!error) {
    return { code: "UNKNOWN", message: "Unknown error" };
  }
  return {
    code: error.code !== undefined ? String(error.code) : "ERROR",
    message: error.details || error.message || String(error),
  };
}

exports.enableDucksProxy = () => {
  let audioServiceCtor = null;
  let client = null;
  const activeStreams = new Map();

  const loadProto = () => {
    if (audioServiceCtor) {
      return audioServiceCtor;
    }
    const protoPath = resolveProtoPath();
    if (!fs.existsSync(protoPath)) {
      logger.error("audio.proto not found", { protoPath });
      return null;
    }
    const packageDefinition = protoLoader.loadSync(protoPath, {
      keepCase: true,
      longs: String,
      enums: String,
      defaults: true,
      oneofs: true,
    });
    const loaded = grpc.loadPackageDefinition(packageDefinition);
    audioServiceCtor = loaded?.audio?.proto?.v1?.audio?.Audio || null;
    return audioServiceCtor;
  };

  loadProto();

  const closeClient = () => {
    for (const [id, call] of activeStreams.entries()) {
      try {
        call.cancel();
      } catch (err) {
        logger.debug("failed cancelling stream", { id, error: err.message });
      }
    }
    activeStreams.clear();
    if (client) {
      try {
        client.close();
      } catch (err) {
        logger.debug("failed closing grpc client", { error: err.message });
      }
      client = null;
    }
  };

  ipcMain.handle("ducks.initialize", (_e, data) => {
    logger.debug("ducks.initialize", data);
    const endpoint = data?.endpoint;
    if (!endpoint || typeof endpoint !== "string") {
      return { ok: false, error: { code: "INVALID_ARGUMENT", message: "endpoint is required" } };
    }
    const AudioCtor = loadProto();
    if (!AudioCtor) {
      return { ok: false, error: { code: "PROTO_MISSING", message: "audio.proto could not be loaded" } };
    }
    closeClient();
    client = new AudioCtor(endpoint, grpc.credentials.createInsecure());
    return { ok: true };
  });

  ipcMain.handle("ducks.call", (_e, data) => {
    const { rpc, request } = data || {};
    logger.debug("ducks.call", { rpc });

    if (!client) {
      return Promise.resolve({
        error: { code: "NOT_INITIALIZED", message: "Audio engine gRPC client is not initialized" },
        response: null,
      });
    }
    if (!rpc || typeof rpc !== "string" || typeof client[rpc] !== "function") {
      return Promise.resolve({
        error: { code: "UNKNOWN_RPC", message: `Unknown RPC method: ${String(rpc)}` },
        response: null,
      });
    }

    let payload = request || {};
    if (
      rpc === "PlaySoundboardClip" &&
      typeof payload.filePath === "string" &&
      payload.filePath.startsWith("builtin://")
    ) {
      const resolvedPath = resolveBuiltinSoundPath(payload.filePath);
      if (!resolvedPath) {
        return Promise.resolve({
          error: {
            code: "NOT_FOUND",
            message: `Built-in soundboard file not found: ${payload.filePath}`,
          },
          response: null,
        });
      }
      payload = { ...payload, filePath: resolvedPath };
    }

    return new Promise((resolve) => {
      try {
        client[rpc](payload, (error, response) => {
          if (error) {
            logger.debug("ducks.call error", { rpc, error: serializeError(error) });
            resolve({ error: serializeError(error), response: null });
            return;
          }
          resolve({ error: null, response });
        });
      } catch (err) {
        resolve({ error: serializeError(err), response: null });
      }
    });
  });

  ipcMain.on("ducks.stream", (e, data) => {
    const { rpc, request, id } = data || {};
    if (!id || typeof id !== "string") {
      return;
    }
    if (!client) {
      e.reply(`ducks.stream.response.error[${id}]`, {
        code: "NOT_INITIALIZED",
        message: "Audio engine gRPC client is not initialized",
      });
      return;
    }
    if (!rpc || typeof rpc !== "string" || typeof client[rpc] !== "function") {
      e.reply(`ducks.stream.response.error[${id}]`, {
        code: "UNKNOWN_RPC",
        message: `Unknown streaming RPC method: ${String(rpc)}`,
      });
      return;
    }

    const existing = activeStreams.get(id);
    if (existing) {
      existing.cancel();
      activeStreams.delete(id);
    }

    const call = client[rpc](request || {});
    activeStreams.set(id, call);

    call.on("data", (response) => {
      if (!e.sender.isDestroyed()) {
        e.reply(`ducks.stream.response[${id}]`, response);
      }
    });
    call.on("end", () => {
      activeStreams.delete(id);
      if (!e.sender.isDestroyed()) {
        e.reply(`ducks.stream.response.end[${id}]`);
      }
    });
    call.on("error", (err) => {
      activeStreams.delete(id);
      if (!e.sender.isDestroyed()) {
        e.reply(`ducks.stream.response.error[${id}]`, serializeError(err));
      }
    });
    call.on("status", (status) => {
      if (!e.sender.isDestroyed()) {
        e.reply(`ducks.stream.response.status[${id}]`, status);
      }
    });
  });

  ipcMain.on("ducks.stream.cancel", (_e, id) => {
    const call = activeStreams.get(id);
    if (call) {
      try {
        call.cancel();
      } catch (err) {
        logger.debug("error cancelling stream", { id, error: err.message });
      }
      activeStreams.delete(id);
    }
  });

  return closeClient;
};
