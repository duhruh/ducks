export interface UiohookKeyEvent {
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

export declare class Uiohook {
  start(): boolean;
  stop(): void;
  registerShortcut(
    keys: number[],
    callback: (event: UiohookKeyEvent) => void
  ): number;
  unregisterShortcut(keysOrId: number[] | number): boolean;
  unregisterAllShortcuts(): void;
  on(event: "keydown" | "keyup", listener: (event: UiohookKeyEvent) => void): this;
  off(event: "keydown" | "keyup", listener: (event: UiohookKeyEvent) => void): this;
  removeListener(
    event: "keydown" | "keyup",
    listener: (event: UiohookKeyEvent) => void
  ): this;
}

declare const uiohook: Uiohook;
export default uiohook;
