const { ipcMain } = require("electron");

exports.enablePlatform = () => {
  ipcMain.on("process.platform", (event) => {
    event.returnValue = process.platform;
  });
};
