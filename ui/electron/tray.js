const fs = require("fs");
const path = require("path");
const { Menu, Tray, nativeImage, screen } = require("electron");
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

function positionTrayWindow(win, trayBounds) {
  if (!win || win.isDestroyed()) {
    return;
  }

  const [winWidth, winHeight] = win.getSize();
  const hasTrayBounds =
    trayBounds &&
    typeof trayBounds.x === "number" &&
    typeof trayBounds.y === "number" &&
    (trayBounds.width > 0 || trayBounds.height > 0);

  const display = hasTrayBounds
    ? screen.getDisplayNearestPoint({
        x: Math.round(trayBounds.x + trayBounds.width / 2),
        y: Math.round(trayBounds.y + trayBounds.height / 2),
      })
    : screen.getPrimaryDisplay();

  const workArea = display.workArea;
  const edgePad = 8;
  const gap = 6;

  let x = hasTrayBounds
    ? Math.round(trayBounds.x + trayBounds.width / 2 - winWidth / 2)
    : Math.round(workArea.x + workArea.width - winWidth - edgePad);

  const minX = workArea.x + edgePad;
  const maxX = Math.max(minX, workArea.x + workArea.width - winWidth - edgePad);
  x = Math.max(minX, Math.min(maxX, x));

  const isTopTaskbar =
    hasTrayBounds && trayBounds.y < workArea.y + workArea.height / 2;

  let y = isTopTaskbar
    ? Math.round(workArea.y + gap)
    : Math.round(workArea.y + workArea.height - winHeight - gap);

  const minY = workArea.y + gap;
  const maxY = Math.max(minY, workArea.y + workArea.height - winHeight - gap);
  y = Math.max(minY, Math.min(maxY, y));

  win.setPosition(x, y, false);
}

function createAppTray({ onTogglePopover, onShowMain, onToggleEngine, onQuit }) {
  const iconPath = getAppIconPath();
  if (!iconPath) {
    logger.warn("Unable to locate Ducks tray icon; skipping tray creation");
    return {
      tray: null,
      setTooltip() {},
      destroy() {},
    };
  }

  const image = nativeImage.createFromPath(iconPath);
  const tray = new Tray(image);
  tray.setToolTip("Ducks — Standby");

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Open Ducks",
      click: () => onShowMain(),
    },
    {
      label: "Start / Stop Engine",
      click: () => onToggleEngine(),
    },
    { type: "separator" },
    {
      label: "Quit Ducks",
      click: () => onQuit(),
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on("click", () => onTogglePopover(tray.getBounds()));
  tray.on("double-click", () => onShowMain());

  return {
    tray,
    setTooltip(text) {
      if (!tray.isDestroyed()) {
        tray.setToolTip(text);
      }
    },
    destroy() {
      if (!tray.isDestroyed()) {
        tray.destroy();
      }
    },
  };
}

module.exports = {
  getAppIconPath,
  positionTrayWindow,
  createAppTray,
};
