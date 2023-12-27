const { logger } = require("./logger");

const protocolName = "audio";

const callback = (request, callback) => {
  const url = request.url.replace(`${protocolName}://`, "");
  try {
    return callback(decodeURIComponent(url));
  } catch (error) {
    // Handle the error as needed
    logger.error("audio.protocol: ", error);
  }
};

exports.registerAudioProtocol = (protocol) => {
  protocol.registerFileProtocol(protocolName, callback);
};
