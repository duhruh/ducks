import { isWindows } from "../core/utils";

const ipcRenderer = window.require("electron").ipcRenderer;

const osKeyMap = {
  win32: {
    ControlLeft: 162,
    ControlRight: 163,
    AltLeft: 164,
    AltRight: 165,
  },
};
export default class NativeKeybindService {
  constructor(keyMap) {
    this.callbacks = {};
    this.registerCallbacks({
      keyEvent: this.keyEventHandler,
      error: this.errorHandler,
    });

    for (const p in keyMap) {
      this.registerKeybinding(keyMap[p]);
    }
  }

  keyEventHandler = (e, { webEvents, iohookEvent }) => {
    console.log("dispatchEvent-->", webEvents);
    webEvents.forEach((e) =>
      document.dispatchEvent(new KeyboardEvent("keydown", e))
    );
  };

  errorHandler = (e) => {
    console.log("NativeKeybindService error", e);
  };

  convertEventToNative = (event) => {
    console.log("convertEventToNative");
    if (isWindows()) {
      console.log("its windows");
      if (event.code in osKeyMap.win32) {
        console.log("code");
        return osKeyMap.win32[event.code];
      }
    }

    return event.keyCode;
  };

  registerCallbacks = (callbacks = {}) => {
    this.callbacks = {
      ...this.callbacks,
      ...callbacks,
    };

    ipcRenderer.on("keybinding.event", this.callbacks.keyEvent);
  };

  stopKeyboardEvents = () => {
    ipcRenderer.removeListener("keybinding.event", this.callbacks.keyEvent);
  };
  registerKeybinding = (binding) => {
    let codes = binding.events.map(this.convertEventToNative);
    ipcRenderer.send("keybinding.register", {
      key: codes,
      events: binding.events,
    });
  };
  unregisterKeybinding = (binding) => {
    let codes = binding.events.map(this.convertEventToNative);
    ipcRenderer.send("keybinding.unregister", { key: codes });
  };
  unregisterAllKeybindings = () => {
    ipcRenderer.send("keybinding.unregisterAll");
  };
}
