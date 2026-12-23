const { ipcMain } = require("electron");
const { spawn } = require("child_process");
const { logger } = require("./logger");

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
    if (!config || typeof config.exe !== "string" || config.exe.trim() === "") {
      sendToWindow("spawnProcess.stderr", "Invalid executable path");
      return;
    }

    if (isProcessRunning()) {
      killProcess();
    }

    const args = Array.isArray(config.args) ? config.args.map(String) : [];
    try {
      const child = spawn(config.exe, args, { windowsHide: true });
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
    e.returnValue = {
      exe: process.env.DUCKS_AUDIO_EXE || "",
      configPath: process.env.DUCKS_AUDIO_CONFIG || "",
    };
  });

  ipcMain.on("spawnProcess.isRunning", (e) => {
    e.returnValue = isProcessRunning();
  });

  ipcMain.on("spawnProcess.kill", () => {
    killProcess();
  });

  return killProcess;
};
