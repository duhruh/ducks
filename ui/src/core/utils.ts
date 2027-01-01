import type { SerializedKeyEvent } from "../types/models";

export const isDevelopmentEnv = (): boolean => {
  return import.meta.env.DEV;
};

export const deepCopy = <T>(obj: T): T => JSON.parse(JSON.stringify(obj)) as T;

export const cloneKeyboardEvent = (event: KeyboardEvent): SerializedKeyEvent => ({
  key: event.key,
  code: event.code,
  altKey: event.altKey,
  charCode: event.charCode,
  ctrlKey: event.ctrlKey,
  keyCode: event.keyCode,
  metaKey: event.metaKey,
  shiftKey: event.shiftKey,
  which: event.which,
});

export const lastArrayItem = <T>(arr: T[]): T | undefined => arr[arr.length - 1];

export const generateId = (): string => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

const WINDOWS = "win32";

export const isWindows = (): boolean => {
  if (window.ducksApi) {
    return window.ducksApi.platform.getPlatform() === WINDOWS;
  }
  return navigator.userAgent.toLowerCase().includes("win");
};

export const toAudioUrl = (filePath: string): string => {
  if (/^(blob:|data:|https?:\/\/|audio:\/\/)/i.test(filePath)) {
    return filePath;
  }
  if (filePath.startsWith("builtin://")) {
    if (typeof window !== "undefined" && Boolean(window.ducksApi)) {
      return `audio:///?path=${encodeURIComponent(filePath)}`;
    }
    return `./sounds/${encodeURIComponent(filePath.slice("builtin://".length))}`;
  }
  return `audio:///?path=${encodeURIComponent(filePath)}`;
};
