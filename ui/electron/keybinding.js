const path = require("path");
const { ipcMain, app } = require("electron");
const { logger } = require("./logger");

let uiohook = null;
const uiohookCandidates = [];
if (app?.isPackaged && process.resourcesPath) {
  uiohookCandidates.push(path.join(process.resourcesPath, "native", "uiohook"));
}
uiohookCandidates.push("../../third_party/javascript/uiohook");

for (const candidate of uiohookCandidates) {
  try {
    uiohook = require(candidate);
    logger.debug("Loaded native uiohook addon", { candidate });
    break;
  } catch (err) {
    logger.debug("Native uiohook candidate failed", {
      candidate,
      error: err.message,
    });
  }
}

if (!uiohook) {
  logger.warn("Native uiohook addon unavailable; global keybindings disabled");
}

function serializeKeyCombo(keys) {
  if (!Array.isArray(keys)) {
    return null;
  }
  const normalized = keys.map((k) => Number(k)).filter((k) => Number.isFinite(k));
  if (normalized.length === 0) {
    return null;
  }
  return JSON.stringify(normalized);
}

exports.enableKeybinding = (getWindow) => {
  const registeredKeys = new Map();

  if (uiohook) {
    try {
      uiohook.start();
    } catch (err) {
      logger.error("Failed to start uiohook", { error: err.message });
    }
  }

  ipcMain.on("keybinding.register", (e, data) => {
    logger.debug("keybinding.register", data);
    if (!uiohook || !data) {
      return;
    }
    const comboKey = serializeKeyCombo(data.key);
    if (!comboKey || registeredKeys.has(comboKey)) {
      return;
    }

    const keys = JSON.parse(comboKey);
    const shortcutId = uiohook.registerShortcut(keys, (event) => {
      logger.debug("shortcut triggered", { comboKey, event });
      const win = typeof getWindow === "function" ? getWindow() : null;
      const target = win && !win.isDestroyed() ? win.webContents : e.sender;
      if (target && !target.isDestroyed()) {
        target.send("keybinding.event", {
          webEvents: data.events || [],
          uiohookEvent: event,
        });
      }
    });
    registeredKeys.set(comboKey, { keys, shortcutId });
  });

  ipcMain.on("keybinding.unregister", (_e, data) => {
    logger.debug("keybinding.unregister", data);
    if (!uiohook || !data) {
      return;
    }
    const comboKey = serializeKeyCombo(data.key);
    if (!comboKey) {
      return;
    }
    const entry = registeredKeys.get(comboKey);
    if (!entry) {
      return;
    }
    uiohook.unregisterShortcut(entry.shortcutId);
    registeredKeys.delete(comboKey);
  });

  ipcMain.on("keybinding.unregisterAll", () => {
    logger.debug("keybinding.unregisterAll");
    if (uiohook) {
      uiohook.unregisterAllShortcuts();
    }
    registeredKeys.clear();
  });

  return () => {
    if (uiohook) {
      try {
        uiohook.unregisterAllShortcuts();
        uiohook.stop();
      } catch (err) {
        logger.debug("Error stopping uiohook", { error: err.message });
      }
    }
    registeredKeys.clear();
  };
};
