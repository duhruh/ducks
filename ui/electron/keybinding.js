const { ipcMain } = require("electron");
const { logger } = require("./logger");

let uiohook = null;
try {
  uiohook = require("../../third_party/javascript/uiohook");
} catch (err) {
  logger.warn("Native uiohook addon unavailable; global keybindings disabled", {
    error: err.message,
  });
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
