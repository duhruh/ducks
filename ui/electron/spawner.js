const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { logger } = require("./logger");

let app = null;
let ipcMain = null;
try {
  const electron = require("electron");
  if (electron && typeof electron === "object") {
    app = electron.app || null;
    ipcMain = electron.ipcMain || null;
  }
} catch {
  app = null;
  ipcMain = null;
}

function ensureUserConfigFile(defaultConfigPath) {
  const userConfigPath = path.join(app.getPath("userData"), "ducks.toml");
  try {
    if (!fs.existsSync(userConfigPath) && defaultConfigPath && fs.existsSync(defaultConfigPath)) {
      fs.mkdirSync(path.dirname(userConfigPath), { recursive: true });
      fs.copyFileSync(defaultConfigPath, userConfigPath);
      logger.debug("Seeded default user ducks.toml", { userConfigPath, defaultConfigPath });
    }
    return fs.existsSync(userConfigPath) ? userConfigPath : defaultConfigPath || "";
  } catch (err) {
    logger.warn("Failed to seed user ducks.toml", { error: err.message });
    return defaultConfigPath || "";
  }
}

function resolveDefaultEnginePaths() {
  const exeName = process.platform === "win32" ? "ducks-engine.exe" : "ducks-engine";
  const legacyExeName =
    process.platform === "win32" ? "ducks-engine-legacy.exe" : "ducks-engine-legacy";
  const devExeName = process.platform === "win32" ? "main.exe" : "main";

  const envExe = (process.env.DUCKS_AUDIO_EXE || "").trim();
  const envConfig = (process.env.DUCKS_AUDIO_CONFIG || "").trim();

  if (app?.isPackaged && process.resourcesPath) {
    const bundledNativeExe = path.join(process.resourcesPath, "bin", exeName);
    const bundledLegacyExe = path.join(process.resourcesPath, "bin", legacyExeName);
    const defaultConfig = path.join(process.resourcesPath, "config", "ducks.default.toml");
    const defaultEngineFile = path.join(process.resourcesPath, "config", "default-engine.txt");

    const nativeExists = fs.existsSync(bundledNativeExe);
    const legacyExists = fs.existsSync(bundledLegacyExe);
    const isBundled = nativeExists || legacyExists;

    let markerDefault = "native";
    try {
      if (fs.existsSync(defaultEngineFile)) {
        const raw = fs.readFileSync(defaultEngineFile, "utf8").trim().toLowerCase();
        if (raw === "juce" || raw === "native") {
          markerDefault = raw;
        }
      }
    } catch {
      markerDefault = "native";
    }

    const activeDefault =
      markerDefault === "juce" && legacyExists
        ? "juce"
        : nativeExists
        ? "native"
        : legacyExists
        ? "juce"
        : "native";

    const defaultBundledExe =
      activeDefault === "juce" && legacyExists
        ? bundledLegacyExe
        : nativeExists
        ? bundledNativeExe
        : legacyExists
        ? bundledLegacyExe
        : "";

    const configPath =
      envConfig || ensureUserConfigFile(fs.existsSync(defaultConfig) ? defaultConfig : "");
    return {
      exe: envExe || defaultBundledExe,
      configPath,
      isBundled,
      engines:
        nativeExists || legacyExists
          ? {
              native: nativeExists ? bundledNativeExe : undefined,
              juce: legacyExists ? bundledLegacyExe : undefined,
              activeDefault,
            }
          : undefined,
    };
  }

  const envJuceExe = (process.env.DUCKS_AUDIO_EXE_JUCE || "").trim();
  const envNativeExe = (process.env.DUCKS_AUDIO_EXE_NATIVE || "").trim();

  const juceCandidates = [
    path.resolve(__dirname, "../../audio/ducks", devExeName),
    path.resolve(__dirname, "../../bazel-bin/audio/ducks", devExeName),
  ];
  const juceExe =
    envJuceExe || envExe || juceCandidates.find((p) => fs.existsSync(p)) || "";

  const nativeCandidates = [
    path.resolve(__dirname, "../../audio/native", devExeName),
    path.resolve(__dirname, "../../bazel-bin/audio/native", devExeName),
  ];
  const nativeExe =
    envNativeExe || nativeCandidates.find((p) => fs.existsSync(p)) || "";

  const exe = envExe || nativeExe || juceExe || "";

  const configCandidates = [
    path.resolve(__dirname, "../../audio/ducks.toml"),
    path.resolve(__dirname, "../../audio/ducks.example.toml"),
  ];
  const configPath = envConfig || configCandidates.find((p) => fs.existsSync(p)) || "";

  return {
    exe,
    configPath,
    isBundled: false,
    engines: {
      juce: juceExe || undefined,
      native: nativeExe || undefined,
      activeDefault: nativeExe ? "native" : juceExe ? "juce" : "native",
    },
  };
}

function getUserVst3Root() {
  if (process.platform === "win32") {
    const localAppData =
      process.env.LOCALAPPDATA ||
      (app && typeof app.getPath === "function" ? app.getPath("appData") : "");
    return localAppData
      ? path.join(localAppData, "Programs", "Common", "VST3")
      : "";
  }
  const userData =
    app && typeof app.getPath === "function" ? app.getPath("userData") : "";
  return userData ? path.join(userData, "vst3") : "";
}

exports.getUserVst3Root = getUserVst3Root;
exports.resolveDefaultEnginePaths = resolveDefaultEnginePaths;

exports.enableProcessSpawner = (getWindow) => {
  let currentProcess = null;

  const isProcessRunning = () =>
    currentProcess !== null &&
    !currentProcess.killed &&
    currentProcess.exitCode === null;

  const sendToWindow = (channel, payload) => {
    const win = typeof getWindow === "function" ? getWindow() : null;
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  };

  const killProcess = () => {
    if (isProcessRunning()) {
      logger.debug("killing child audio engine process");
      try {
        currentProcess.kill();
      } catch (err) {
        logger.error("failed to kill child process", { error: err.message });
      }
    }
    currentProcess = null;
  };

  ipcMain.on("spawnProcess.start", (_e, data) => {
    logger.debug("spawnProcess.start", { data });
    const config = Array.isArray(data) ? data[0] : data;
    const defaults = resolveDefaultEnginePaths();
    const rawExe = config && typeof config.exe === "string" ? config.exe.trim() : "";
    const exePath = rawExe || defaults.exe;

    if (!exePath) {
      sendToWindow("spawnProcess.stderr", "Invalid executable path and no bundled audio engine found");
      sendToWindow("spawnProcess.exit", -1);
      return;
    }

    if (isProcessRunning()) {
      killProcess();
    }

    const args = Array.isArray(config?.args) ? config.args.map(String) : [];
    const hasConfigArg = args.some((arg) => arg.startsWith("--config"));
    if (!hasConfigArg && defaults.configPath) {
      args.push(`--config=${defaults.configPath}`);
    }
    const hasExtraPluginDir = args.some((arg) => arg.startsWith("--extra-plugin-dir"));
    const userVst3Root = getUserVst3Root();
    if (!hasExtraPluginDir && userVst3Root) {
      args.push(`--extra-plugin-dir=${userVst3Root}`);
    }

    try {
      const child = spawn(exePath, args, { windowsHide: true });
      currentProcess = child;

      child.stdout.on("data", (chunk) => {
        const text = chunk.toString();
        logger.debug(text, { io: "stdout" });
        sendToWindow("spawnProcess.stdout", text);
      });
      child.stderr.on("data", (chunk) => {
        const text = chunk.toString();
        logger.debug(text, { io: "stderr" });
        sendToWindow("spawnProcess.stderr", text);
      });
      child.on("error", (err) => {
        logger.error("child process error", { error: err.message });
        sendToWindow("spawnProcess.stderr", `Process error: ${err.message}`);
      });
      child.on("exit", (code) => {
        logger.debug("process exited", { code });
        if (currentProcess === child) {
          currentProcess = null;
        }
        sendToWindow("spawnProcess.exit", code);
      });
    } catch (err) {
      logger.error("failed to spawn process", { error: err.message });
      sendToWindow("spawnProcess.stderr", `Failed to spawn process: ${err.message}`);
    }
  });

  ipcMain.on("spawnProcess.defaults", (e) => {
    e.returnValue = resolveDefaultEnginePaths();
  });

  ipcMain.on("spawnProcess.isRunning", (e) => {
    e.returnValue = isProcessRunning();
  });

  ipcMain.on("spawnProcess.kill", () => {
    killProcess();
  });

  return killProcess;
};
