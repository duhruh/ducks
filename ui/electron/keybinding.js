const { ipcMain } = require("electron");
const { logger } = require("./logger");
const  ioHook = require("../../third_party/javascript/com/github/wilix-team/iohook");

const registeredKeys = [];

exports.enableKeybinding = (win) => {
  ioHook.useRawcode(true);
  ioHook.start(false);

  //   ioHook.on("keydown", console.log);

  ipcMain.on("keybinding.register", (e, data) => {
    logger.debug("keybinding.register", data);
    if (registeredKeys.includes(data.key)) {
      return;
    }

    registeredKeys.push(data.key);
    ioHook.registerShortcut(data.key, (event) => {
      logger.debug("registerShortcut", event);

      e.reply("keybinding.event", {
        webEvents: data.events,
        iohookEvent: event,
      });
    });
  });

  ipcMain.on("keybinding.unregister", (e, data) => {
    logger.debug("keybinding.unregister", data);

    ioHook.unregisterShortcutByKeys(data.key);

    const index = registeredKeys.indexOf(data.key);
    if (index > -1) {
      registeredKeys.splice(index, 1);
    }
  });

  ipcMain.on("keybinding.unregisterAll", (e, data) => {
    logger.debug("keybinding.unregisterAll");
    ioHook.unregisterAllShortcuts();

    for (let i = 0; i < registeredKeys.length; i++) {
      registeredKeys.pop();
    }
  });
};
