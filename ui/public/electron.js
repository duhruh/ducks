const path = require("path");
const { app, BrowserWindow, ipcMain, protocol } = require("electron");
const {
  DucksUpdater,
  initVelopackApp,
  wasLaunchedAfterVelopackUpdate,
} = require("../electron/updater");

// Must run before any other Electron startup logic so Velopack can intercept install/update hooks.
initVelopackApp();

if (process.platform === "win32") {
  app.setAppUserModelId("dev.ducksapp");
}

const { enableWindowEvents, attachWindowListeners } = require("../electron/window");
const { enableDucksProxy } = require("../electron/ducks");
const { enableProcessSpawner } = require("../electron/spawner");
const { AUDIO_SCHEME_PRIVILEGE, registerAudioProtocol } = require("../electron/audio");
const { enableKeybinding } = require("../electron/keybinding");
const { enablePlatform } = require("../electron/platform");
const { DucksPluginStore } = require("../electron/pluginStore");
const { createAppTray, getAppIconPath, positionTrayWindow } = require("../electron/tray");

protocol.registerSchemesAsPrivileged([AUDIO_SCHEME_PRIVILEGE]);

let mainWindow = null;
let splashWindow = null;
let splashReadyPromise = null;
let trayWindow = null;
let lastTrayBlurAt = 0;
let appTray = null;
let isQuitting = false;
let stopProcess = () => {};
let stopKeybinding = () => {};
let closeDucksClient = () => {};
let handlersRegistered = false;
let latestTrayState = {
  isStarted: false,
  isRunning: false,
  deviceName: "",
  sampleRate: 0,
  activeGraphId: "",
};

const ducksUpdater = new DucksUpdater();
const pluginStore = new DucksPluginStore();
const getWindow = () => mainWindow;

function hideTrayWindow() {
  if (trayWindow && !trayWindow.isDestroyed() && trayWindow.isVisible()) {
    trayWindow.hide();
  }
}

function destroyTrayWindow() {
  if (trayWindow && !trayWindow.isDestroyed()) {
    trayWindow.destroy();
  }
  trayWindow = null;
}

function destroyTray() {
  destroyTrayWindow();
  if (appTray) {
    appTray.destroy();
    appTray = null;
  }
}

function createTrayWindow() {
  if (trayWindow && !trayWindow.isDestroyed()) {
    return trayWindow;
  }

  const preloadPath = path.resolve(__dirname, "../electron/preload.js");
  const iconPath = getAppIconPath();
  const win = new BrowserWindow({
    width: 304,
    height: 344,
    icon: iconPath || undefined,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    roundedCorners: false,
    thickFrame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      preload: preloadPath,
    },
  });

  trayWindow = win;
  win.loadURL(getAppUrl("#/tray"));

  win.on("blur", () => {
    lastTrayBlurAt = Date.now();
    if (!win.isDestroyed()) {
      win.hide();
    }
  });

  win.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on("closed", () => {
    if (trayWindow === win) {
      trayWindow = null;
    }
  });

  return win;
}

function toggleTrayWindow(trayBounds) {
  const win = createTrayWindow();
  if (win.isVisible()) {
    win.hide();
    return;
  }
  if (Date.now() - lastTrayBlurAt < 250) {
    return;
  }
  positionTrayWindow(win, trayBounds);
  win.show();
  win.focus();
}

function requestEngineToggle() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("tray.toggleEngineRequest");
  }
}

function showMainWindow() {
  hideTrayWindow();
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.show();
    mainWindow.focus();
    return;
  }
  if (app.isReady()) {
    createWindow({ showOnReady: true });
  }
}

function quitApp() {
  isQuitting = true;
  app.quit();
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    showMainWindow();
  });
}

function broadcastUpdateStatus(status) {
  const targets = [splashWindow, mainWindow];
  for (const win of targets) {
    if (win && !win.isDestroyed()) {
      win.webContents.send("updater.status", status);
      if (typeof status.progress === "number") {
        win.webContents.send("updater.progress", { progress: status.progress });
      }
    }
  }
}

ducksUpdater.onStatusChange((status) => {
  broadcastUpdateStatus(status);
});

pluginStore.onProgress((event) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("pluginStore.progress", event);
  }
});

function teardownNativeResources() {
  stopKeybinding();
  closeDucksClient();
  stopProcess();
}

function getAppUrl(hashRoute = "") {
  const isDev = !app.isPackaged;
  const devUrl = process.env.VITE_DEV_SERVER_URL || "http://localhost:5173";
  if (isDev) {
    return `${devUrl}${hashRoute}`;
  }
  return `file://${path.join(__dirname, "../build/index.html")}${hashRoute}`;
}

function createSplashWindow() {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.show();
    splashWindow.focus();
    if (!splashReadyPromise) {
      splashReadyPromise = Promise.resolve();
    }
    return splashWindow;
  }

  const preloadPath = path.resolve(__dirname, "../electron/preload.js");
  const iconPath = getAppIconPath();
  const win = new BrowserWindow({
    width: 384,
    height: 440,
    icon: iconPath || undefined,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    roundedCorners: false,
    thickFrame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    center: true,
    show: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      preload: preloadPath,
    },
  });

  splashWindow = win;

  let resolveReady;
  let readySettled = false;
  let safetyTimer = null;
  const markReady = () => {
    if (readySettled) {
      return;
    }
    readySettled = true;
    if (safetyTimer) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    resolveReady();
  };

  splashReadyPromise = new Promise((resolve) => {
    resolveReady = resolve;
  });
  safetyTimer = setTimeout(markReady, 2000);

  win.loadURL(getAppUrl("#/splash"));

  win.once("ready-to-show", () => {
    if (splashWindow === win && !win.isDestroyed()) {
      win.show();
    }
    markReady();
  });

  win.on("closed", () => {
    if (splashWindow === win) {
      splashWindow = null;
      splashReadyPromise = null;
    }
    markReady();
  });

  return win;
}

function closeSplashWindow() {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close();
  }
  splashWindow = null;
  splashReadyPromise = null;
}

async function prepareSplashForUpdateRestart() {
  isQuitting = true;
  destroyTray();
  teardownNativeResources();
  createSplashWindow();
  if (splashReadyPromise) {
    await splashReadyPromise;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.hide();
  }
}

function registerUpdaterHandlers() {
  ipcMain.handle("updater.getVersion", () => app.getVersion());

  ipcMain.handle("updater.getStatus", () => ducksUpdater.getStatus());

  ipcMain.handle("updater.check", async () => {
    const status = await ducksUpdater.checkForUpdates();
    return {
      updateAvailable: status.phase === "available" || status.phase === "ready",
      version: status.targetVersion,
      status,
      error: status.error,
    };
  });

  ipcMain.handle("updater.download", async () => {
    return ducksUpdater.downloadUpdate();
  });

  ipcMain.handle("updater.apply", async () => {
    await ducksUpdater.applyUpdateAndRestart({
      beforeExit: prepareSplashForUpdateRestart,
    });
  });

  ipcMain.handle("updater.install", async () => {
    const currentStatus = ducksUpdater.getStatus();
    if (currentStatus.phase !== "ready") {
      const downloaded = await ducksUpdater.downloadUpdate();
      if (downloaded.phase !== "ready") {
        throw new Error(
          downloaded.error || downloaded.message || "Update download failed"
        );
      }
    }
    await ducksUpdater.applyUpdateAndRestart({
      beforeExit: prepareSplashForUpdateRestart,
    });
  });

  ipcMain.handle("updater.previewSplash", async () => {
    createSplashWindow();
    try {
      await ducksUpdater.runSplashPreview();
    } finally {
      closeSplashWindow();
    }
  });
}

function registerPluginStoreHandlers() {
  ipcMain.handle("pluginStore.fetchCatalog", (_e, options) =>
    pluginStore.fetchCatalog(options || {})
  );
  ipcMain.handle("pluginStore.getInstalled", () => pluginStore.getInstalled());
  ipcMain.handle("pluginStore.install", (_e, data) =>
    pluginStore.installPlugin(data?.slug)
  );
  ipcMain.handle("pluginStore.uninstall", (_e, data) =>
    pluginStore.uninstallPlugin(data?.slug)
  );
  ipcMain.handle("pluginStore.openPluginsFolder", () =>
    pluginStore.openPluginsFolder()
  );
  ipcMain.handle("pluginStore.openExternal", (_e, data) =>
    pluginStore.openExternal(data?.url)
  );
}

function registerTrayHandlers() {
  ipcMain.handle("tray.getState", () => latestTrayState);

  ipcMain.on("tray.syncState", (_e, nextState) => {
    if (!nextState || typeof nextState !== "object") {
      return;
    }
    latestTrayState = {
      isStarted: Boolean(nextState.isStarted),
      isRunning: Boolean(nextState.isRunning),
      deviceName:
        typeof nextState.deviceName === "string" ? nextState.deviceName : "",
      sampleRate:
        typeof nextState.sampleRate === "number" ? nextState.sampleRate : 0,
      activeGraphId:
        typeof nextState.activeGraphId === "string"
          ? nextState.activeGraphId
          : "",
    };

    if (appTray) {
      const tooltip = latestTrayState.isRunning
        ? "Ducks — Engine Live"
        : latestTrayState.isStarted
        ? "Ducks — Starting..."
        : "Ducks — Standby";
      appTray.setTooltip(tooltip);
    }

    if (trayWindow && !trayWindow.isDestroyed()) {
      trayWindow.webContents.send("tray.state", latestTrayState);
    }
  });

  ipcMain.on("tray.toggleEngine", () => {
    requestEngineToggle();
  });

  ipcMain.on("tray.openMainWindow", () => {
    hideTrayWindow();
    showMainWindow();
  });

  ipcMain.on("tray.quitApp", () => {
    quitApp();
  });

  ipcMain.on("tray.hidePopover", () => {
    hideTrayWindow();
  });
}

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
  registerUpdaterHandlers();
  registerPluginStoreHandlers();
  registerTrayHandlers();
}

function createWindow({ showOnReady = true } = {}) {
  const isDev = !app.isPackaged;
  const preloadPath = path.resolve(__dirname, "../electron/preload.js");
  const iconPath = getAppIconPath();

  const win = new BrowserWindow({
    width: 1422,
    height: 800,
    icon: iconPath || undefined,
    frame: false,
    show: false,
    backgroundColor: "#102544",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      preload: preloadPath,
    },
  });

  mainWindow = win;
  attachWindowListeners(win);

  win.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on("closed", () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  win.once("ready-to-show", () => {
    if (showOnReady && !win.isDestroyed()) {
      win.show();
    }
    closeSplashWindow();
  });

  win.loadURL(getAppUrl());

  if (isDev) {
    win.webContents.openDevTools({ mode: "detach" });
  }
}

if (gotSingleInstanceLock) {
  app.whenReady().then(async () => {
    registerIpcAndProtocols();

    const shouldShowSplash =
      app.isPackaged ||
      process.env.DUCKS_DEBUG_UPDATE === "true" ||
      process.argv.includes("--post-update");

    if (shouldShowSplash) {
      createSplashWindow();
      const isPostUpdate =
        wasLaunchedAfterVelopackUpdate() || process.argv.includes("--post-update");
      const bootResult = await ducksUpdater.runBootUpdateCheck({
        waitForSplashVisible: () => splashReadyPromise ?? Promise.resolve(),
        isPostUpdate,
        beforeRestart: () => {
          isQuitting = true;
          destroyTray();
          teardownNativeResources();
        },
      });
      if (bootResult.shouldRestart) {
        return;
      }
    }

    if (!appTray) {
      appTray = createAppTray({
        onTogglePopover: toggleTrayWindow,
        onShowMain: showMainWindow,
        onToggleEngine: requestEngineToggle,
        onQuit: quitApp,
      });
    }
    createWindow({ showOnReady: true });
    createTrayWindow();
  });
}

app.on("before-quit", () => {
  isQuitting = true;
  destroyTray();
  teardownNativeResources();
  ducksUpdater.applyUpdateOnQuitIfPending();
});

app.on("window-all-closed", () => {
  if (isQuitting || !appTray) {
    stopProcess();
    if (process.platform !== "darwin") {
      app.quit();
    }
  }
});

app.on("activate", () => {
  showMainWindow();
});
