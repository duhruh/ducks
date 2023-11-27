const { ipcMain } = require("electron");
const { spawn } = require("child_process");
const { logger } = require("./logger");

exports.enableProcessSpawner = (win) => {
  let currentProcess = null;
  ipcMain.on("spawProcess", (e, data) => {
    logger.debug("spawning process", { data });

    currentProcess = spawn(data[0].exe, data[0].args);
    currentProcess.stdout.on("data", (data) => {
      logger.debug(data.toString(), { io: "stdout" });
      win.webContents.send("spawnProcess.stdout", data.toString());
    });
    currentProcess.stderr.on("data", (data) => {
      logger.debug(data.toString(), { io: "stderr" });
      win.webContents.send("spawnProcess.stderr", data.toString());
    });
    currentProcess.on("exit", (code) => {
      logger.debug("process exited");
      win.webContents.send("spawnProcess.exit", code);
    });
  });

  ipcMain.on("spawProcess.isRunning", (e) => {
    e.returnValue = currentProcess.killed();
  });

  ipcMain.on("spawProcess.kill", () => {
    if (currentProcess !== null) {
      logger.debug("killing process");
      currentProcess.kill();
      currentProcess = null;
    }
  });
};
