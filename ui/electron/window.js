const { ipcMain } = require("electron");
const { logger } = require("./logger");

exports.enableWindowEvents = (win) => {
  ipcMain.on("closeWindow", () => {
    logger.debug("closing window");
    win.close();
  });
  ipcMain.on("maximizeWindow", () => {
    if (win.isMaximized()) {
      logger.debug("restoring window");
      win.restore();
    } else {
      logger.debug("maximizing window");
      win.maximize();
    }
  });
  ipcMain.on("lowerWindow", () => {
    win.minimize();
  });

  ipcMain.on("windowPosition", (event) => {
    event.returnValue = win.getPosition();
  });

  win.on("maximize", () => {
    logger.debug("sending maximized event to web");
    win.webContents.send("isMaximized");
  });
  win.on("unmaximize", () => {
    logger.debug("sending unmaximized event to web");
    win.webContents.send("isRestored");
  });
};
