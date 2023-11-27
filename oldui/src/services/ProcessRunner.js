const ipcRenderer = window.require("electron").ipcRenderer;

class ProcessRunner {
  constructor() {
    this.cbloggerCb = Function.prototype;
    this.startCb = Function.prototype;
    this.stopCb = Function.prototype;
    this.runningCb = Function.prototype;
  }
  onProcessOutput = (e, output) => {
    this.loggerCb(output);
    if (output.includes("Server listening")) {
      this.runningCb();
    }
  };
  onLogs = (loggerCb) => {
    this.loggerCb = loggerCb;
  };
  onStart = (startCb) => {
    this.startCb = startCb;
  };
  onStop = (stopCb) => {
    this.stopCb = stopCb;
  };
  onRunning = (runningCb) => {
    this.runningCb = runningCb;
  };

  setExecConfig = (exe, config) => {
    this.exe = exe;
    this.config = config;
  };
  onProcessExit = (e, code) => {
    this.onProcessOutput(e, `Child exited with code ${code}`);
  };
  start = () => {
    this.startCb();

    ipcRenderer.removeListener("spawnProcess.stdout", this.onProcessOutput);
    ipcRenderer.removeListener("spawnProcess.stderr", this.onProcessOutput);
    ipcRenderer.removeListener("spawnProcess.exit", this.onProcessExit);

    ipcRenderer.on("spawnProcess.stdout", this.onProcessOutput);
    ipcRenderer.on("spawnProcess.stderr", this.onProcessOutput);
    ipcRenderer.on("spawnProcess.exit", this.onProcessExit);

    ipcRenderer.send("spawProcess", [
      { exe: this.exe, args: ["--config=" + this.config] },
    ]);
  };
  restart = () => {
    this.stop();
    this.start();
  };
  stop = () => {
    this.stopCb();
    ipcRenderer.send("spawProcess.kill");
  };
}

export default ProcessRunner;
