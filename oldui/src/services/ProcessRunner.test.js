import ProcessRunner from "./ProcessRunner";

describe("ProcessRunner", () => {
  test("onProcessOutput", () => {
    const process = new ProcessRunner();

    const onLogs = jest.fn();
    // const onStart = jest.fn();
    // const onStop = jest.fn();
    const onRunning = jest.fn();

    process.onLogs(onLogs);
    process.onRunning(onRunning);

    process.onProcessOutput(null, "Server listening");

    expect(onLogs).toBeCalled();
    expect(onRunning).toBeCalled();
  });

  test("onProcessOutput on running wont be called when Server listening not present", () => {
    const process = new ProcessRunner();

    const onLogs = jest.fn();
    // const onStart = jest.fn();
    // const onStop = jest.fn();
    const onRunning = jest.fn();

    process.onLogs(onLogs);
    process.onRunning(onRunning);

    process.onProcessOutput(null, "something");

    expect(onLogs).toBeCalled();
    expect(onRunning).not.toBeCalled();
  });

  test("setExecConfig", () => {
    const process = new ProcessRunner();

    // const onLogs = jest.fn();
    // const onStart = jest.fn();
    // const onStop = jest.fn();
    // const onRunning = jest.fn();

    process.setExecConfig("some.exe", "config/path");

    expect(process.exe).toBe("some.exe");
    expect(process.config).toBe("config/path");
  });

  test("onProcessExit", () => {
    const process = new ProcessRunner();

    const onLogs = jest.fn();
    process.onLogs(onLogs);
    // const onStart = jest.fn();
    // const onStop = jest.fn();
    // const onRunning = jest.fn();
    process.onProcessExit(null, 123);

    expect(onLogs).toBeCalledWith("Child exited with code 123");
  });

  test("start", () => {
    const process = new ProcessRunner();
    const onStart = jest.fn();
    process.onStart(onStart);

    const { on, send, removeListener } = window.require("electron").ipcRenderer;

    process.start();

    expect(onStart).toBeCalled();
    expect(removeListener).toBeCalledTimes(3);
    expect(on).toBeCalledTimes(3);
    expect(send).toBeCalledTimes(1);
  });

  test("restart", () => {
    const process = new ProcessRunner();
    process.stop = jest.fn();
    process.start = jest.fn();

    process.restart();

    expect(process.stop).toHaveBeenCalled();
    expect(process.start).toHaveBeenCalled();
  });

  test("stop", () => {
    const process = new ProcessRunner();
    const onStop = jest.fn();
    process.onStop(onStop);
    const { send } = window.require("electron").ipcRenderer;

    process.stop();

    expect(onStop).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
  });
});
