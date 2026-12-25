const fs = require("fs");
const path = require("path");
const { Menu, Tray, nativeImage } = require("electron");
const { logger } = require("./logger");

function getAppIconPath() {
  const candidates = [
    path.resolve(__dirname, "../build/favicon.ico"),
    path.resolve(__dirname, "../public/favicon.ico"),
    path.resolve(__dirname, "../build/logo192.png"),
    path.resolve(__dirname, "../public/logo192.png"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function createAppTray({ onShow, onQuit }) {
  const iconPath = getAppIconPath();
  if (!iconPath) {
    logger.warn("Unable to locate Ducks tray icon; skipping tray creation");
    return {
      tray: null,
      destroy() {},
    };
  }

  const image = nativeImage.createFromPath(iconPath);
  const tray = new Tray(image);
  tray.setToolTip("Ducks");

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Open Ducks",
      click: () => onShow(),
    },
    { type: "separator" },
    {
      label: "Quit Ducks",
      click: () => onQuit(),
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on("click", () => onShow());
  tray.on("double-click", () => onShow());

  return {
    tray,
    destroy() {
      if (!tray.isDestroyed()) {
        tray.destroy();
      }
    },
  };
}

module.exports = {
  getAppIconPath,
  createAppTray,
};
