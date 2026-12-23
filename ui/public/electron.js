const path = require("path");
const { app, BrowserWindow, protocol } = require("electron");

const { enableWindowEvents, attachWindowListeners } = require("../electron/window");
const { enableDucksProxy } = require("../electron/ducks");
const { enableProcessSpawner } = require("../electron/spawner");
const { AUDIO_SCHEME_PRIVILEGE, registerAudioProtocol } = require("../electron/audio");
const { enableKeybinding } = require("../electron/keybinding");
const { enablePlatform } = require("../electron/platform");

protocol.registerSchemesAsPrivileged([AUDIO_SCHEME_PRIVILEGE]);

let mainWindow = null;
let stopProcess = () => {};
let stopKeybinding = () => {};
let closeDucksClient = () => {};
let handlersRegistered = false;

const getWindow = () => mainWindow;

function registerIpcAndProtocols() {
  if (handlersRegistered) {
    return;
  }
  handlersRegistered = true;

  registerAudioProtocol(protocol);
  enableWindowEvents(getWindow);
  closeDucksClient = enableDucksProxy();
  stopProcess = enableProcessSpawner(getWindow);
  stopKeybinding = enableKeybinding(getWindow);
  enablePlatform();
}

function createWindow() {
  const isDev = !app.isPackaged;
  const preloadPath = path.resolve(__dirname, "../electron/preload.js");

  const win = new BrowserWindow({
    width: 1422,
    height: 800,
    frame: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      preload: preloadPath,
    },
  });

  mainWindow = win;
  attachWindowListeners(win);

  win.on("closed", () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || "http://localhost:5173";
  win.loadURL(
    isDev
      ? devUrl
      : `file://${path.join(__dirname, "../build/index.html")}`
  );

  if (isDev) {
    win.webContents.openDevTools({ mode: "detach" });
  }
}

app.whenReady().then(() => {
  registerIpcAndProtocols();
  createWindow();
});

app.on("before-quit", () => {
  stopKeybinding();
  closeDucksClient();
  stopProcess();
});

app.on("window-all-closed", () => {
  stopProcess();
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
