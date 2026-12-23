type LogCallback = (output: string) => void;
type VoidCallback = () => void;

class ProcessRunner {
  private loggerCb: LogCallback = () => {};
  private startCb: VoidCallback = () => {};
  private stopCb: VoidCallback = () => {};
  private runningCb: VoidCallback = () => {};
  private exe = "";
  private config = "";
  private cleanups: Array<() => void> = [];

  onProcessOutput = (output: string): void => {
    const lines = output.split(/\r?\n/).filter((line) => line.length > 0);
    for (const line of lines) {
      this.loggerCb(line);
      if (line.includes("Server listening")) {
        this.runningCb();
      }
    }
  };

  onProcessExit = (code: number | null): void => {
    this.onProcessOutput(`Child exited with code ${code ?? "unknown"}`);
    this.stopCb();
  };

  onLogs = (loggerCb: LogCallback): void => {
    this.loggerCb = loggerCb;
  };

  onStart = (startCb: VoidCallback): void => {
    this.startCb = startCb;
  };

  onStop = (stopCb: VoidCallback): void => {
    this.stopCb = stopCb;
  };

  onRunning = (runningCb: VoidCallback): void => {
    this.runningCb = runningCb;
  };

  setExecConfig = (exe: string, config: string): void => {
    this.exe = exe;
    this.config = config;
  };

  private detachListeners = (): void => {
    for (const cleanup of this.cleanups) {
      cleanup();
    }
    this.cleanups = [];
  };

  start = (): void => {
    if (!window.ducksApi) {
      this.onProcessOutput("Electron bridge (ducksApi) is unavailable");
      return;
    }

    this.detachListeners();
    this.startCb();

    this.cleanups.push(
      window.ducksApi.process.onStdout(this.onProcessOutput),
      window.ducksApi.process.onStderr(this.onProcessOutput),
      window.ducksApi.process.onExit(this.onProcessExit)
    );

    const trimmedExe = this.exe.trim();
    const trimmedConfig = this.config.trim();
    const args = trimmedConfig ? [`--config=${trimmedConfig}`] : [];
    window.ducksApi.process.start(trimmedExe, args);
  };

  restart = (): void => {
    this.stop();
    this.start();
  };

  stop = (): void => {
    this.detachListeners();
    this.stopCb();
    window.ducksApi?.process.kill();
  };
}

export default ProcessRunner;
