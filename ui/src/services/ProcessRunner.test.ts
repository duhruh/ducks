import { describe, expect, it, vi } from "vitest";
import ProcessRunner from "./ProcessRunner";
import WindowService from "./WindowService";

describe("ProcessRunner & WindowService", () => {
  it("spawns and kills process via ducksApi", () => {
    const onStdout = vi.fn(() => () => {});
    const onStderr = vi.fn(() => () => {});
    const onExit = vi.fn(() => () => {});
    const start = vi.fn();
    const kill = vi.fn();
    window.ducksApi = {
      platform: { getPlatform: () => "win32" },
      window: {
        close: vi.fn(),
        minimize: vi.fn(),
        maximize: vi.fn(async () => ({ state: "maximized" as const })),
        getPosition: vi.fn(() => [10, 20] as [number, number]),
        onMaximized: vi.fn(() => () => {}),
        onRestored: vi.fn(() => () => {}),
      },
      audio: {
        initialize: vi.fn(async () => ({ ok: true })),
        call: vi.fn(async () => ({ error: null, response: null })),
        startStream: vi.fn(() => () => {}),
      },
      process: {
        start,
        kill,
        isRunning: vi.fn(() => true),
        onStdout,
        onStderr,
        onExit,
      },
      keybinding: {
        register: vi.fn(),
        unregister: vi.fn(),
        unregisterAll: vi.fn(),
        onEvent: vi.fn(() => () => {}),
      },
    };

    const runner = new ProcessRunner();
    const logs: string[] = [];
    const onRunning = vi.fn();
    runner.onLogs((l) => logs.push(l));
    runner.onRunning(onRunning);
    runner.setExecConfig("ducks.exe", "ducks.toml");
    runner.start();

    expect(start).toHaveBeenCalledWith("ducks.exe", ["--config=ducks.toml"]);
    runner.onProcessOutput("Booting engine\r\nServer listening on 127.0.0.1:50051\n");
    expect(onRunning).toHaveBeenCalledTimes(1);
    expect(logs).toEqual([
      "Booting engine",
      "Server listening on 127.0.0.1:50051",
    ]);

    runner.stop();
    expect(kill).toHaveBeenCalledTimes(1);

    const win = new WindowService();
    expect(win.getPosition()).toEqual([10, 20]);
    win.closeWindow();
    win.lowerWindow();
    expect(window.ducksApi!.window.close).toHaveBeenCalledTimes(1);
    expect(window.ducksApi!.window.minimize).toHaveBeenCalledTimes(1);
  });
});
