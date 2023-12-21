const DEVELOPMENT_ENV = "development";
const ipcRenderer = window.require("electron").ipcRenderer;

export const isDevelopmentEnv = () => {
  return process.env.NODE_ENV === DEVELOPMENT_ENV;
};

export const deepCopy = (obj: any) => JSON.parse(JSON.stringify(obj));

export const cloneKeyboardEvent = (event: KeyboardEvent) => ({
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

export const lastArrayItem = (arr: any) => arr[arr.length - 1];

const WINDOWS = "win32";

export const isWindows = () => {
  const platform = ipcRenderer.sendSync("process.platform");
  return platform === WINDOWS;
};
