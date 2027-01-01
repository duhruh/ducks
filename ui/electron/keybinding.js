const path = require("path");
const { ipcMain, app } = require("electron");
const { logger } = require("./logger");

let hotkeys = null;
const hotkeysCandidates = [];
if (app?.isPackaged && process.resourcesPath) {
  hotkeysCandidates.push(path.join(process.resourcesPath, "native", "hotkeys"));
}
hotkeysCandidates.push("../native/hotkeys");

for (const candidate of hotkeysCandidates) {
  try {
    hotkeys = require(candidate);
    logger.debug("Loaded native hotkeys addon", { candidate });
    break;
  } catch (err) {
    logger.debug("Native hotkeys candidate failed", {
      candidate,
      error: err.message,
    });
  }
}

if (!hotkeys) {
  logger.warn("Native hotkeys addon unavailable; global keybindings disabled");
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

  if (hotkeys) {
    try {
      hotkeys.start();
    } catch (err) {
      logger.error("Failed to start native hotkeys", { error: err.message });
    }
  }

  ipcMain.on("keybinding.register", (e, data) => {
    logger.debug("keybinding.register", data);
    if (!hotkeys || !data) {
      return;
    }
    const comboKey = serializeKeyCombo(data.key);
    if (!comboKey || registeredKeys.has(comboKey)) {
      return;
    }

    const keys = JSON.parse(comboKey);
    const shortcutId = hotkeys.registerShortcut(keys, (event) => {
      logger.debug("shortcut triggered", { comboKey, event });
      const win = typeof getWindow === "function" ? getWindow() : null;
      const target = win && !win.isDestroyed() ? win.webContents : e.sender;
      if (target && !target.isDestroyed()) {
        target.send("keybinding.event", {
          webEvents: data.events || [],
          keyEvent: event,
        });
      }
    });
    registeredKeys.set(comboKey, { keys, shortcutId });
  });

  ipcMain.on("keybinding.unregister", (_e, data) => {
    logger.debug("keybinding.unregister", data);
    if (!hotkeys || !data) {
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
    hotkeys.unregisterShortcut(entry.shortcutId);
    registeredKeys.delete(comboKey);
  });

  ipcMain.on("keybinding.unregisterAll", () => {
    logger.debug("keybinding.unregisterAll");
    if (hotkeys) {
      hotkeys.unregisterAllShortcuts();
    }
    registeredKeys.clear();
  });

  return () => {
    if (hotkeys) {
      try {
        hotkeys.unregisterAllShortcuts();
        hotkeys.stop();
      } catch (err) {
        logger.debug("Error stopping native hotkeys", { error: err.message });
      }
    }
    registeredKeys.clear();
  };
};
