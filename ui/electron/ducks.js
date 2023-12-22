const grpc = require("@grpc/grpc-js");
const protoLoader = require("@grpc/proto-loader");
const { ipcMain, app } = require("electron");
const { logger } = require("./logger");

exports.enableDucksProxy = (win) => {
  let ducksProtoPath = app.getAppPath() + "/../audio/proto/v1/audio/audio.proto";
  let packageDefinition = protoLoader.loadSync(ducksProtoPath, {
    keepCase: true,
    longs: String,
    enums: String,
    defaults: true,
    oneofs: true,
  });

  let ducksProto = grpc.loadPackageDefinition(packageDefinition).audio.proto.v1.audio;

  let client = null;

  ipcMain.on("ducks.initialize", (e, data) => {
    logger.debug("ducks.initialize: ", data);
    client = new ducksProto.Audio(
      data.endpoint,
      grpc.credentials.createInsecure()
    );
  });

  const resolver = (event, id) => (error, response) => {
    logger.debug("response", { id, error, response });
    event.reply(id, { error, response });
  };

  ipcMain.on("ducks.call", (e, data) => {
    const { rpc, request, id } = data;
    logger.debug("request", { id, data });
    client[rpc](request, resolver(e, id));
  });

  ipcMain.on("ducks.stream", (e, data) => {
    const { rpc, request, id } = data;
    if (client === null || !(rpc in client)) {
      return;
    }
    let call = client[rpc](request);

    call.on("data", (response) => {
      e.reply("ducks.stream.response[" + id + "]", response);
    });
    call.on("end", (data) => {
      e.reply("ducks.stream.response.end[" + id + "]", data);
    });
    call.on("error", (er) => {
      e.reply("ducks.stream.response.error[" + id + "]", er);
    });
    call.on("status", (status) => {
      e.reply("ducks.stream.response.status[" + id + "]", status);
    });

    ipcMain.on(id, (e) => {
      if (call !== null) {
        call.cancel();
      }
      ipcMain.removeAllListeners(id);
    });
  });
};
