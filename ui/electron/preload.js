const { contextBridge, ipcRenderer, webUtils } = require("electron");

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const ducksApi = {
  platform: {
    getPlatform: () => ipcRenderer.sendSync("process.platform"),
  },
  files: {
    getPathForFile: (file) =>
      webUtils && typeof webUtils.getPathForFile === "function"
        ? webUtils.getPathForFile(file)
        : "",
  },
  window: {
    close: () => ipcRenderer.send("closeWindow"),
    minimize: () => ipcRenderer.send("lowerWindow"),
    maximize: () => ipcRenderer.invoke("maximizeWindow"),
    getPosition: () => ipcRenderer.sendSync("windowPosition"),
    onMaximized: (cb) => subscribe("isMaximized", cb),
    onRestored: (cb) => subscribe("isRestored", cb),
  },
  audio: {
    initialize: (endpoint) => ipcRenderer.invoke("ducks.initialize", { endpoint }),
    call: (rpc, request = {}) => ipcRenderer.invoke("ducks.call", { rpc, request }),
    startStream: (rpc, request, id, callbacks = {}) => {
      const cleanups = [];
      if (callbacks.onData) {
        cleanups.push(subscribe(`ducks.stream.response[${id}]`, callbacks.onData));
      }
      if (callbacks.onEnd) {
        cleanups.push(subscribe(`ducks.stream.response.end[${id}]`, callbacks.onEnd));
      }
      if (callbacks.onError) {
        cleanups.push(subscribe(`ducks.stream.response.error[${id}]`, callbacks.onError));
      }
      if (callbacks.onStatus) {
        cleanups.push(subscribe(`ducks.stream.response.status[${id}]`, callbacks.onStatus));
      }

      ipcRenderer.send("ducks.stream", { rpc, request, id });

      return () => {
        ipcRenderer.send("ducks.stream.cancel", id);
        for (const cleanup of cleanups) {
          cleanup();
        }
      };
    },
  },
  process: {
    start: (exe, args = []) => ipcRenderer.send("spawnProcess.start", { exe, args }),
    kill: () => ipcRenderer.send("spawnProcess.kill"),
    isRunning: () => ipcRenderer.sendSync("spawnProcess.isRunning"),
    getDefaults: () => ipcRenderer.sendSync("spawnProcess.defaults"),
    onStdout: (cb) => subscribe("spawnProcess.stdout", cb),
    onStderr: (cb) => subscribe("spawnProcess.stderr", cb),
    onExit: (cb) => subscribe("spawnProcess.exit", cb),
  },
  keybinding: {
    register: (key, events) => ipcRenderer.send("keybinding.register", { key, events }),
    unregister: (key) => ipcRenderer.send("keybinding.unregister", { key }),
    unregisterAll: () => ipcRenderer.send("keybinding.unregisterAll"),
    onEvent: (cb) => subscribe("keybinding.event", cb),
  },
  updater: {
    getVersion: () => ipcRenderer.invoke("updater.getVersion"),
    getStatus: () => ipcRenderer.invoke("updater.getStatus"),
    check: () => ipcRenderer.invoke("updater.check"),
    download: () => ipcRenderer.invoke("updater.download"),
    apply: () => ipcRenderer.invoke("updater.apply"),
    install: () => ipcRenderer.invoke("updater.install"),
    previewSplash: () => ipcRenderer.invoke("updater.previewSplash"),
    onStatus: (cb) => subscribe("updater.status", cb),
    onProgress: (cb) => subscribe("updater.progress", cb),
  },
  pluginStore: {
    fetchCatalog: (options) => ipcRenderer.invoke("pluginStore.fetchCatalog", options),
    getInstalled: () => ipcRenderer.invoke("pluginStore.getInstalled"),
    install: (slug) => ipcRenderer.invoke("pluginStore.install", { slug }),
    uninstall: (slug) => ipcRenderer.invoke("pluginStore.uninstall", { slug }),
    openPluginsFolder: () => ipcRenderer.invoke("pluginStore.openPluginsFolder"),
    openExternal: (url) => ipcRenderer.invoke("pluginStore.openExternal", { url }),
    onProgress: (cb) => subscribe("pluginStore.progress", cb),
  },
  tray: {
    getState: () => ipcRenderer.invoke("tray.getState"),
    syncState: (state) => ipcRenderer.send("tray.syncState", state),
    toggleEngine: () => ipcRenderer.send("tray.toggleEngine"),
    toggleMute: () => ipcRenderer.send("tray.toggleMute"),
    toggleBypass: () => ipcRenderer.send("tray.toggleBypass"),
    selectPreset: (presetId) => ipcRenderer.send("tray.selectPreset", presetId),
    openMainWindow: () => ipcRenderer.send("tray.openMainWindow"),
    quitApp: () => ipcRenderer.send("tray.quitApp"),
    hidePopover: () => ipcRenderer.send("tray.hidePopover"),
    onStateChange: (cb) => subscribe("tray.state", cb),
    onToggleEngineRequest: (cb) => subscribe("tray.toggleEngineRequest", cb),
    onToggleMuteRequest: (cb) => subscribe("tray.toggleMuteRequest", cb),
    onToggleBypassRequest: (cb) => subscribe("tray.toggleBypassRequest", cb),
    onSelectPresetRequest: (cb) => subscribe("tray.selectPresetRequest", cb),
  },
  app: {
    getLoginItem: () => ipcRenderer.invoke("app.getLoginItem"),
    setLoginItem: (options) => ipcRenderer.invoke("app.setLoginItem", options),
    openWindowsSoundSettings: (page = "sound") =>
      ipcRenderer.invoke("app.openWindowsSoundSettings", page),
    consumePendingDeepLink: () => ipcRenderer.invoke("app.consumePendingDeepLink"),
    onDeepLink: (cb) => subscribe("app.deepLink", cb),
  },
  virtualDriver: {
    getStatus: () => ipcRenderer.invoke("virtualDriver.getStatus"),
    install: () => ipcRenderer.invoke("virtualDriver.install"),
    uninstall: () => ipcRenderer.invoke("virtualDriver.uninstall"),
  },
};

contextBridge.exposeInMainWorld("ducksApi", ducksApi);
