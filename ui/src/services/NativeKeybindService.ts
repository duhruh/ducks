import { isWindows } from "../core/utils";
import type { NativeKeybindPayload } from "../types/ducksApi";
import type { KeyBinding, SerializedKeyEvent } from "../types/models";

const osKeyMap: Record<string, Record<string, number>> = {
  win32: {
    ControlLeft: 162,
    ControlRight: 163,
    AltLeft: 164,
    AltRight: 165,
    ShiftLeft: 160,
    ShiftRight: 161,
  },
};

export default class NativeKeybindService {
  private unsubscribe: (() => void) | null = null;

  constructor(keyMap: Record<string, KeyBinding> = {}) {
    this.registerCallbacks(this.keyEventHandler);

    for (const key in keyMap) {
      if (Object.prototype.hasOwnProperty.call(keyMap, key)) {
        this.registerKeybinding(keyMap[key]);
      }
    }
  }

  keyEventHandler = (payload: NativeKeybindPayload): void => {
    payload.webEvents.forEach((ev) => {
      document.dispatchEvent(new KeyboardEvent("keydown", ev));
    });
  };

  convertEventToNative = (event: SerializedKeyEvent): number => {
    if (isWindows() && event.code in osKeyMap.win32) {
      return osKeyMap.win32[event.code];
    }
    return event.keyCode;
  };

  registerCallbacks = (handler: (payload: NativeKeybindPayload) => void): void => {
    this.stopKeyboardEvents();
    if (!window.ducksApi) {
      return;
    }
    this.unsubscribe = window.ducksApi.keybinding.onEvent(handler);
  };

  stopKeyboardEvents = (): void => {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
  };

  registerKeybinding = (binding: KeyBinding): void => {
    if (!window.ducksApi || !binding?.events?.length) {
      return;
    }
    const codes = binding.events.map(this.convertEventToNative);
    window.ducksApi.keybinding.register(codes, binding.events);
  };

  unregisterKeybinding = (binding: KeyBinding): void => {
    if (!window.ducksApi || !binding?.events?.length) {
      return;
    }
    const codes = binding.events.map(this.convertEventToNative);
    window.ducksApi.keybinding.unregister(codes);
  };

  unregisterAllKeybindings = (): void => {
    window.ducksApi?.keybinding.unregisterAll();
  };
}
