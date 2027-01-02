export interface HotkeyEvent {
  type: "keydown" | "keyup" | "shortcut";
  keycode: number;
  rawcode: number;
  keychar: number;
  mask: number;
  time: number;
  altKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  shortcutId?: number;
  keys?: number[];
}

export declare class Hotkeys {
  start(): boolean;
  stop(): void;
  registerShortcut(
    keys: number[],
    callback: (event: HotkeyEvent) => void
  ): number;
  unregisterShortcut(keysOrId: number[] | number): boolean;
  unregisterAllShortcuts(): void;
  on(event: "keydown" | "keyup", listener: (event: HotkeyEvent) => void): this;
  off(event: "keydown" | "keyup", listener: (event: HotkeyEvent) => void): this;
  removeListener(
    event: "keydown" | "keyup",
    listener: (event: HotkeyEvent) => void
  ): this;
}

declare const hotkeys: Hotkeys;
export default hotkeys;
