import { beforeEach, describe, expect, it, vi } from "vitest";
import AudioService from "./AudioService";
import type { DucksApi } from "../types/ducksApi";

function installMockApi() {
  const cancel = vi.fn();
  const api: DucksApi = {
    platform: { getPlatform: vi.fn(() => "win32") },
    window: {
      close: vi.fn(),
      minimize: vi.fn(),
      maximize: vi.fn(async () => ({ state: "maximized" as const })),
      getPosition: vi.fn(() => [0, 0] as [number, number]),
      onMaximized: vi.fn(() => () => {}),
      onRestored: vi.fn(() => () => {}),
    },
    audio: {
      initialize: vi.fn(async () => ({ ok: true })),
      call: vi.fn(async () => ({ error: null, response: { ok: true } })) as DucksApi["audio"]["call"],
      startStream: vi.fn(() => cancel),
    },
    process: {
      start: vi.fn(),
      kill: vi.fn(),
      isRunning: vi.fn(() => false),
      onStdout: vi.fn(() => () => {}),
      onStderr: vi.fn(() => () => {}),
      onExit: vi.fn(() => () => {}),
    },
    keybinding: {
      register: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      onEvent: vi.fn(() => () => {}),
    },
  };
  window.ducksApi = api;
  return { api, cancel };
}

describe("AudioService", () => {
  beforeEach(() => {
    installMockApi();
  });

  it("initializes with an endpoint", async () => {
    const service = new AudioService();
    await service.initialize("127.0.0.1:50051");
    expect(window.ducksApi?.audio.initialize).toHaveBeenCalledWith("127.0.0.1:50051");
  });

  it("throws when initialize returns error", async () => {
    vi.mocked(window.ducksApi!.audio.initialize).mockResolvedValueOnce({
      ok: false,
      error: { code: "PROTO_MISSING", message: "missing proto" },
    });
    const service = new AudioService();
    await expect(service.initialize("bad")).rejects.toThrow("missing proto");
  });

  it("forwards unary RPC calls", async () => {
    const service = new AudioService();
    await service.ListAudioDevices();
    await service.SetAudioDevice({ input: { name: "mic", type: "ASIO" } });
    await service.CurrentAudioDevice();
    await service.ListPlugins();
    await service.DescribePlugin({ name: "reagate" });
    await service.ListGraphs();
    await service.GetCurrentGraph();
    await service.StopGraph();
    await service.SetMasterGain(0.5);
    expect(window.ducksApi?.audio.call).toHaveBeenCalledWith("SetPluginParameter", {
      nodeId: "__MASTER_GAIN__",
      parameter: { name: "Gain", value: 0.5 },
    });
  });

  it("starts and stops spectrum stream cleanly", () => {
    const cancel = vi.fn();
    vi.mocked(window.ducksApi!.audio.startStream).mockReturnValue(cancel);
    const service = new AudioService();
    service.SpectrumAnalyserStop();
    expect(cancel).not.toHaveBeenCalled();

    service.SpectrumAnalyser();
    expect(window.ducksApi?.audio.startStream).toHaveBeenCalledTimes(1);

    service.SpectrumAnalyserStop();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("starts and stops editPlugin stream cleanly", () => {
    const cancel = vi.fn();
    vi.mocked(window.ducksApi!.audio.startStream).mockReturnValue(cancel);
    const service = new AudioService();
    service.DoneEditPlugin();
    expect(cancel).not.toHaveBeenCalled();

    service.EditPlugin({ nodeId: "g.n", position: { x: 10, y: 20 } });
    expect(window.ducksApi?.audio.startStream).toHaveBeenCalledTimes(1);

    service.DoneEditPlugin();
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
