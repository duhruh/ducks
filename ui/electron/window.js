const { ipcMain } = require("electron");
const { logger } = require("./logger");

exports.enableWindowEvents = (getWindow) => {
  ipcMain.on("closeWindow", () => {
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      logger.debug("closing window");
      win.close();
    }
  });

  ipcMain.handle("maximizeWindow", () => {
    const win = getWindow();
    if (!win || win.isDestroyed()) {
      return { state: "restored" };
    }
    if (win.isMaximized()) {
      logger.debug("restoring window");
      win.restore();
      return { state: "restored" };
    }
    logger.debug("maximizing window");
    win.maximize();
    return { state: "maximized" };
  });

  ipcMain.on("lowerWindow", () => {
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      win.minimize();
    }
  });

  ipcMain.on("windowPosition", (event) => {
    const win = getWindow();
    event.returnValue = win && !win.isDestroyed() ? win.getPosition() : [0, 0];
  });
};

exports.attachWindowListeners = (win) => {
  win.on("maximize", () => {
    if (!win.isDestroyed()) {
      logger.debug("sending maximized event to web");
      win.webContents.send("isMaximized");
    }
  });
  win.on("unmaximize", () => {
    if (!win.isDestroyed()) {
      logger.debug("sending unmaximized event to web");
      win.webContents.send("isRestored");
    }
  });
};
