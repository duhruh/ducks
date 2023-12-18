const path = require("path");
const { app, BrowserWindow } = require("electron");
const isDev = require("electron-is-dev");

const iohook = require('../../third_party/javascript/com/github/wilix-team/iohook');

// const { enableWindowEvents } = require("../electron/window.js");
// const { enableDucksProxy } = require("../electron/ducks");
// const { enableProcessSpawner } = require("../electron/spawner");
// const { registerAudioProtocol } = require("../electron/audio.js");
// const { enableKeybinding } = require("../electron/keybinding.js");
// const { enablePlatform } = require("../electron/platform.js");

function createWindow() {
  // Create the browser window.
  const win = new BrowserWindow({
    width: 1422,
    height: 800,
    // frame: false,
    // icon: __dirname + "/ducks512.png",
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  // and load the index.html of the app.
  // win.loadFile("index.html");
  win.loadURL(
    isDev
      ? "http://localhost:3000"
      : `file://${path.join(__dirname, "../build/index.html")}`
  );
  // Open the DevTools.
  if (isDev) {
    win.webContents.openDevTools({ mode: "detach" });
  }

//   enableWindowEvents(win);
//   enableDucksProxy(win);
//   enableProcessSpawner(win);
//   enableKeybinding(win);
//   enablePlatform(win);
//   registerAudioProtocol(protocol);
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(createWindow);

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
