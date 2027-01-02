import { beforeEach, describe, expect, it, vi } from "vitest";
import { toAudioUrl } from "../core/utils";
import { SoundboardEngine } from "./SoundboardEngine";
import { generateSoundKey, SOUND_STOP_ALL } from "../components/soundboard/utils";
import type { KeyBinding, SoundItem } from "../types/models";

interface MockAudioInstance {
  src: string;
  preload: string;
  volume: number;
  currentTime: number;
  duration: number;
  paused: boolean;
  ended: boolean;
  seeking: boolean;
  networkState: number;
  error: MediaError | null;
  sinkId?: string;
  play: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  setSinkId: ReturnType<typeof vi.fn>;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  emit: (event: string) => void;
}

function createMockAudioFactory() {
  const created: MockAudioInstance[] = [];

  const factory = (src: string) => {
    const handlers = new Map<string, Set<() => void>>();
    const instance: MockAudioInstance = {
      src,
      preload: "",
      volume: 1,
      currentTime: 0,
      duration: 10,
      paused: true,
      ended: false,
      seeking: false,
      networkState: 1,
      error: null,
      play: vi.fn(() => {
        instance.paused = false;
        instance.ended = false;
        instance.emit("play");
        return Promise.resolve();
      }),
      pause: vi.fn(() => {
        instance.paused = true;
        instance.emit("pause");
      }),
      setSinkId: vi.fn(() => Promise.resolve()),
      addEventListener: vi.fn((name: string, fn: () => void) => {
        if (!handlers.has(name)) {
          handlers.set(name, new Set());
        }
        handlers.get(name)!.add(fn);
      }),
      removeEventListener: vi.fn((name: string, fn: () => void) => {
        handlers.get(name)?.delete(fn);
      }),
      emit: (name: string) => {
        handlers.get(name)?.forEach((fn) => fn());
      },
    };
    created.push(instance);
    return instance as unknown as HTMLAudioElement;
  };

  return { factory, created };
}

const sampleSound = (uuid: string, volume = 0.5): SoundItem => ({
  uuid,
  path: `C:\\audio\\${uuid}.wav`,
  volume,
});

describe("SoundboardEngine", () => {
  let mockFactory: ReturnType<typeof createMockAudioFactory>;
  let engine: SoundboardEngine;

  beforeEach(() => {
    mockFactory = createMockAudioFactory();
    engine = new SoundboardEngine(mockFactory.factory);
  });

  it("syncs sounds and cleans up removed items", () => {
    const s1 = sampleSound("kick", 0.7);
    const s2 = sampleSound("snare", 0.4);
    engine.syncSounds([s1, s2]);
    expect(mockFactory.created).toHaveLength(2);
    expect(mockFactory.created[0].volume).toBe(0.7);
    expect(mockFactory.created[1].volume).toBe(0.4);

    engine.syncSounds([s2]);
    expect(mockFactory.created[0].pause).toHaveBeenCalledTimes(1);
    expect(mockFactory.created[0].removeEventListener).toHaveBeenCalled();
  });

  it("plays, tracks progress, and stops sounds with subscriber notifications", () => {
    const s1 = sampleSound("airhorn", 0.8);
    const listener = vi.fn();
    const unsub = engine.subscribe(listener);

    const initialSnap = engine.getSnapshot();
    expect(engine.getSnapshot()).toBe(initialSnap);

    engine.play(s1);
    const audio = mockFactory.created[0];
    expect(audio.currentTime).toBe(0);
    expect(audio.volume).toBe(0.8);
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(engine.getSnapshot().playingIds.has("airhorn")).toBe(true);
    expect(engine.getSnapshot()).not.toBe(initialSnap);
    expect(listener).toHaveBeenCalled();

    audio.currentTime = 2.5;
    audio.duration = 10;
    audio.emit("timeupdate");
    expect(engine.getSnapshot().progressById.get("airhorn")).toBeCloseTo(0.25);

    engine.stop("airhorn");
    expect(audio.pause).toHaveBeenCalled();
    expect(audio.currentTime).toBe(0);
    expect(engine.getSnapshot().playingIds.has("airhorn")).toBe(false);
    expect(engine.getSnapshot().progressById.has("airhorn")).toBe(false);

    unsub();
  });

  it("clamps volume between 0 and 1", () => {
    const s1 = sampleSound("hat", 0.5);
    engine.syncSounds([s1]);
    engine.setVolume("hat", 1.5);
    expect(mockFactory.created[0].volume).toBe(1);
    engine.setVolume("hat", -0.2);
    expect(mockFactory.created[0].volume).toBe(0);
  });

  it("stops all playing sounds at once", () => {
    const s1 = sampleSound("one");
    const s2 = sampleSound("two");
    engine.play(s1);
    engine.play(s2);
    expect(engine.getSnapshot().playingIds.size).toBe(2);

    engine.stopAll();
    expect(engine.getSnapshot().playingIds.size).toBe(0);
    expect(mockFactory.created[0].pause).toHaveBeenCalled();
    expect(mockFactory.created[1].pause).toHaveBeenCalled();
  });

  it("safely applies output device via setSinkId", () => {
    const s1 = sampleSound("voice");
    engine.syncSounds([s1]);
    engine.setOutputDevice("device-123");
    expect(mockFactory.created[0].setSinkId).toHaveBeenCalledWith("device-123");

    const s2 = sampleSound("late");
    engine.syncSounds([s1, s2]);
    expect(mockFactory.created[1].setSinkId).toHaveBeenCalledWith("device-123");
  });

  it("clears playing state when audio ends naturally", () => {
    const s1 = sampleSound("chime");
    engine.play(s1);
    expect(engine.getSnapshot().playingIds.has("chime")).toBe(true);

    mockFactory.created[0].emit("ended");
    expect(engine.getSnapshot().playingIds.has("chime")).toBe(false);
    expect(engine.getSnapshot().progressById.has("chime")).toBe(false);
  });

  it("dispatches centralized keyboard hotkeys and ignores editable inputs", () => {
    const s1 = sampleSound("boom");
    const keyMap: Record<string, KeyBinding> = {
      [generateSoundKey("boom")]: {
        name: generateSoundKey("boom"),
        sequence: "q",
        events: [
          {
            key: "q",
            code: "KeyQ",
            altKey: false,
            charCode: 0,
            ctrlKey: false,
            keyCode: 81,
            metaKey: false,
            shiftKey: false,
            which: 81,
          },
        ],
      },
      [SOUND_STOP_ALL]: {
        name: SOUND_STOP_ALL,
        sequence: "s",
        events: [
          {
            key: "s",
            code: "KeyS",
            altKey: false,
            charCode: 0,
            ctrlKey: false,
            keyCode: 83,
            metaKey: false,
            shiftKey: false,
            which: 83,
          },
        ],
      },
    };

    const detach = engine.attachKeyListener(
      () => keyMap,
      () => [s1]
    );

    // Typing inside an input should not trigger playback.
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "q", code: "KeyQ", bubbles: true })
    );
    expect(mockFactory.created).toHaveLength(0);
    input.remove();

    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "q", code: "KeyQ", bubbles: true })
    );
    expect(engine.getSnapshot().playingIds.has("boom")).toBe(true);

    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "s", code: "KeyS", bubbles: true })
    );
    expect(engine.getSnapshot().playingIds.size).toBe(0);

    detach();
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "q", code: "KeyQ", bubbles: true })
    );
    expect(engine.getSnapshot().playingIds.size).toBe(0);
  });

  it("disposes cleanly", () => {
    const s1 = sampleSound("bye");
    engine.play(s1);
    engine.dispose();
    expect(engine.getSnapshot().playingIds.size).toBe(0);
    expect(mockFactory.created[0].removeEventListener).toHaveBeenCalled();
  });

  it("handles demo:// clips without requesting audioFactory and stops cleanly", () => {
    const demoSound: SoundItem = {
      uuid: "demo-1",
      path: "demo://quack-alert.wav",
      name: "Quack Alert",
      volume: 0.7,
    };

    engine.syncSounds([demoSound]);
    expect(mockFactory.created).toHaveLength(0);

    engine.play(demoSound);
    expect(mockFactory.created).toHaveLength(0);
    expect(engine.getSnapshot().playingIds.has("demo-1")).toBe(true);

    engine.stop("demo-1");
    expect(engine.getSnapshot().playingIds.has("demo-1")).toBe(false);

    engine.play(demoSound);
    expect(engine.getSnapshot().playingIds.has("demo-1")).toBe(true);

    engine.stopAll();
    expect(engine.getSnapshot().playingIds.size).toBe(0);
  });

  it("supports custom onPlay, onStopAll, and shouldIgnore callbacks in attachKeyListener", () => {
    const s1 = sampleSound("clip-native");
    const keyMap: Record<string, KeyBinding> = {
      [generateSoundKey("clip-native")]: {
        name: generateSoundKey("clip-native"),
        sequence: "q",
        events: [
          {
            key: "q",
            code: "KeyQ",
            altKey: false,
            charCode: 0,
            ctrlKey: false,
            keyCode: 81,
            metaKey: false,
            shiftKey: false,
            which: 81,
          },
        ],
      },
      [SOUND_STOP_ALL]: {
        name: SOUND_STOP_ALL,
        sequence: "s",
        events: [
          {
            key: "s",
            code: "KeyS",
            altKey: false,
            charCode: 0,
            ctrlKey: false,
            keyCode: 83,
            metaKey: false,
            shiftKey: false,
            which: 83,
          },
        ],
      },
    };

    const onPlay = vi.fn();
    const onStopAll = vi.fn();
    let ignore = true;

    const detach = engine.attachKeyListener(
      () => keyMap,
      () => [s1],
      {
        onPlay,
        onStopAll,
        shouldIgnore: () => ignore,
      }
    );

    // Ignored while learning controls
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "q", code: "KeyQ", bubbles: true })
    );
    expect(onPlay).not.toHaveBeenCalled();

    ignore = false;

    // Range sliders (e.g., Mixer faders) should NOT block soundboard hotkeys
    const slider = document.createElement("input");
    slider.type = "range";
    document.body.appendChild(slider);
    slider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "q", code: "KeyQ", bubbles: true })
    );
    slider.remove();

    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onPlay).toHaveBeenCalledWith(s1);
    expect(mockFactory.created).toHaveLength(0);

    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "s", code: "KeyS", bubbles: true })
    );
    expect(onStopAll).toHaveBeenCalledTimes(1);

    detach();
  });

  it("tracks and clears native playback state via markNativePlaying and clearNativePlaying", () => {
    vi.useFakeTimers();
    try {
      engine.markNativePlaying("native-1", 500);
      expect(engine.getSnapshot().playingIds.has("native-1")).toBe(true);
      expect(engine.getSnapshot().progressById.get("native-1")).toBe(1);

      vi.advanceTimersByTime(500);
      expect(engine.getSnapshot().playingIds.has("native-1")).toBe(false);
      expect(engine.getSnapshot().progressById.has("native-1")).toBe(false);

      engine.markNativePlaying("native-a", 5000);
      engine.markNativePlaying("native-b", 5000);
      expect(engine.getSnapshot().playingIds.has("native-a")).toBe(true);
      expect(engine.getSnapshot().playingIds.has("native-b")).toBe(true);

      engine.clearNativePlaying("native-a");
      expect(engine.getSnapshot().playingIds.has("native-a")).toBe(false);
      expect(engine.getSnapshot().playingIds.has("native-b")).toBe(true);

      engine.clearNativePlaying();
      expect(engine.getSnapshot().playingIds.has("native-b")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("syncs authoritative live native clips and progress without premature timer expiry", () => {
    vi.useFakeTimers();
    try {
      engine.setNativeSyncActive(true);
      engine.markNativePlaying("long-clip");
      expect(engine.getSnapshot().playingIds.has("long-clip")).toBe(true);
      expect(engine.getSnapshot().progressById.get("long-clip")).toBe(0);

      // An empty meter tick within the optimistic grace window keeps the newly triggered clip lit.
      engine.syncNativePlayingClips([]);
      expect(engine.getSnapshot().playingIds.has("long-clip")).toBe(true);

      // Engine reports live playback progress.
      engine.syncNativePlayingClips([{ clipId: "long-clip", progress: 0.25 }]);
      expect(engine.getSnapshot().playingIds.has("long-clip")).toBe(true);
      expect(engine.getSnapshot().progressById.get("long-clip")).toBeCloseTo(
        0.25,
        3
      );

      // Even well past the old 2500ms fallback timeout, the clip remains lit while the engine reports it.
      vi.advanceTimersByTime(10000);
      expect(engine.getSnapshot().playingIds.has("long-clip")).toBe(true);

      engine.syncNativePlayingClips([
        { clipId: "long-clip", progress: 0.75 },
        { clipId: "other-clip", progress: 0.4 },
      ]);
      expect(engine.getSnapshot().playingIds.has("long-clip")).toBe(true);
      expect(engine.getSnapshot().playingIds.has("other-clip")).toBe(true);
      expect(engine.getSnapshot().progressById.get("long-clip")).toBeCloseTo(
        0.75,
        3
      );
      expect(engine.getSnapshot().progressById.get("other-clip")).toBeCloseTo(
        0.4,
        3
      );

      // Once the engine stops reporting them, both clear immediately.
      engine.syncNativePlayingClips([]);
      expect(engine.getSnapshot().playingIds.has("long-clip")).toBe(false);
      expect(engine.getSnapshot().playingIds.has("other-clip")).toBe(false);
      expect(engine.getSnapshot().progressById.size).toBe(0);
    } finally {
      engine.setNativeSyncActive(false);
      vi.useRealTimers();
    }
  });

  it("passes blob URLs through toAudioUrl and wraps local paths in audio://", () => {
    expect(toAudioUrl("blob:http://localhost:5173/abc-123")).toBe(
      "blob:http://localhost:5173/abc-123"
    );
    expect(toAudioUrl("data:audio/wav;base64,AAAA")).toBe(
      "data:audio/wav;base64,AAAA"
    );
    expect(toAudioUrl("C:\\sounds\\kick.wav")).toBe(
      `audio:///?path=${encodeURIComponent("C:\\sounds\\kick.wav")}`
    );
  });

  it("maps builtin:// sound paths for browser and Electron environments", () => {
    const win = window as Window & { ducksApi?: unknown };
    const original = win.ducksApi;
    try {
      delete win.ducksApi;
      expect(toAudioUrl("builtin://sub-drop.wav")).toBe("./sounds/sub-drop.wav");

      win.ducksApi = { platform: { getPlatform: () => "win32" } } as unknown as Window["ducksApi"];
      expect(toAudioUrl("builtin://sub-drop.wav")).toBe(
        `audio:///?path=${encodeURIComponent("builtin://sub-drop.wav")}`
      );
    } finally {
      if (original === undefined) {
        delete win.ducksApi;
      } else {
        win.ducksApi = original;
      }
    }
  });

  it("resolves valid built-in sound paths and rejects traversal attempts", async () => {
    const { createRequire } = await import("node:module");
    const req = createRequire(import.meta.url);
    const { resolveBuiltinSoundPath } = req("../../electron/audio.js") as {
      resolveBuiltinSoundPath: (raw: string) => string | null;
    };

    const resolved = resolveBuiltinSoundPath("builtin://sub-drop.wav");
    expect(resolved).toBeTruthy();
    expect(resolved!.replace(/\\/g, "/")).toMatch(/sounds\/sub-drop\.wav$/);

    expect(resolveBuiltinSoundPath("builtin://../secret.wav")).toBeNull();
    expect(resolveBuiltinSoundPath("builtin://sub/dir.wav")).toBeNull();
    expect(resolveBuiltinSoundPath("builtin://sub\\dir.wav")).toBeNull();
    expect(resolveBuiltinSoundPath("builtin://bad.exe")).toBeNull();
    expect(resolveBuiltinSoundPath("builtin://does-not-exist.wav")).toBeNull();
  });

  it("does not redundantly call setSinkId on repeated play calls for the same device", () => {
    const s1 = sampleSound("short-wav");
    engine.setOutputDevice("device-abc");
    engine.play(s1);
    expect(mockFactory.created[0].setSinkId).toHaveBeenCalledTimes(1);

    engine.play(s1);
    expect(mockFactory.created[0].setSinkId).toHaveBeenCalledTimes(1);

    engine.setOutputDevice("device-xyz");
    expect(mockFactory.created[0].setSinkId).toHaveBeenCalledTimes(2);
    expect(mockFactory.created[0].setSinkId).toHaveBeenLastCalledWith("device-xyz");
  });

  it("clears playing state on error and recreates a fresh audio element on next play", () => {
    const s1 = sampleSound("flaky");
    engine.play(s1);
    expect(mockFactory.created).toHaveLength(1);
    expect(engine.getSnapshot().playingIds.has("flaky")).toBe(true);

    mockFactory.created[0].error = { code: 4 } as MediaError;
    mockFactory.created[0].emit("error");
    expect(engine.getSnapshot().playingIds.has("flaky")).toBe(false);
    expect(engine.getSnapshot().progressById.has("flaky")).toBe(false);

    engine.play(s1);
    expect(mockFactory.created).toHaveLength(2);
    expect(engine.getSnapshot().playingIds.has("flaky")).toBe(true);
  });

  it("recovers across stop and play when an element is stuck seeking or fails to reset after ended", () => {
    const s1 = sampleSound("wedged");
    engine.play(s1);
    const first = mockFactory.created[0];
    first.seeking = true;

    engine.stop("wedged");
    expect(engine.getSnapshot().playingIds.has("wedged")).toBe(false);

    engine.play(s1);
    expect(mockFactory.created).toHaveLength(2);

    const second = mockFactory.created[1];
    second.ended = true;
    second.duration = 2;
    Object.defineProperty(second, "currentTime", {
      get: () => 2,
      set: () => {},
      configurable: true,
    });

    engine.play(s1);
    expect(mockFactory.created).toHaveLength(3);
    expect(engine.getSnapshot().playingIds.has("wedged")).toBe(true);
  });

  it("ignores stale rejected play promises after a newer play or stop", async () => {
    const s1 = sampleSound("race");
    let rejectFirst!: (reason?: unknown) => void;
    let firstCall = true;
    const raceFactory = (src: string) => {
      const el = mockFactory.factory(src) as unknown as MockAudioInstance;
      el.play = vi.fn(() => {
        if (firstCall) {
          firstCall = false;
          return new Promise<void>((_res, rej) => {
            rejectFirst = rej;
          });
        }
        el.paused = false;
        el.ended = false;
        el.emit("play");
        return Promise.resolve();
      });
      return el as unknown as HTMLAudioElement;
    };

    const raceEngine = new SoundboardEngine(raceFactory);
    raceEngine.play(s1);
    raceEngine.play(s1);
    rejectFirst(new Error("AbortError"));
    await Promise.resolve();
    await Promise.resolve();

    expect(raceEngine.getSnapshot().playingIds.has("race")).toBe(true);
    raceEngine.dispose();
  });

  it("clears stuck playing state via HTML playback monitor when element ends or pauses silently", () => {
    vi.useFakeTimers();
    try {
      const s1 = sampleSound("silent-end");
      engine.play(s1);
      expect(engine.getSnapshot().playingIds.has("silent-end")).toBe(true);

      // Simulate Chromium ending playback without firing the ended event.
      mockFactory.created[0].ended = true;
      vi.advanceTimersByTime(300);
      expect(engine.getSnapshot().playingIds.has("silent-end")).toBe(false);
      expect(engine.getSnapshot().progressById.has("silent-end")).toBe(false);

      // Simulate pausing without firing pause event.
      engine.play(s1);
      expect(engine.getSnapshot().playingIds.has("silent-end")).toBe(true);
      mockFactory.created[0].paused = true;
      vi.advanceTimersByTime(300);
      expect(engine.getSnapshot().playingIds.has("silent-end")).toBe(false);

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears orphaned native playing IDs on setNativeSyncActive(false) and resets progress on re-trigger", () => {
    engine.setNativeSyncActive(true);
    engine.markNativePlaying("native-long");
    engine.syncNativePlayingClips([{ clipId: "native-long", progress: 0.65 }]);
    expect(engine.getSnapshot().progressById.get("native-long")).toBeCloseTo(0.65, 3);

    engine.markNativePlaying("native-long");
    expect(engine.getSnapshot().progressById.get("native-long")).toBe(0);

    engine.setNativeSyncActive(false);
    expect(engine.getSnapshot().playingIds.has("native-long")).toBe(false);
    expect(engine.getSnapshot().progressById.has("native-long")).toBe(false);
  });

  it("serves full 200, partial 206, 416, and HEAD responses from createAudioResponse", async () => {
    const { createRequire } = await import("node:module");
    const fs = await import("node:fs");
    const req = createRequire(import.meta.url);
    const { createAudioResponse, resolveBuiltinSoundPath } = req(
      "../../electron/audio.js"
    ) as {
      createAudioResponse: (
        filePath: string,
        request?: { method?: string; headers?: { get?: (name: string) => string | null } }
      ) => Response;
      resolveBuiltinSoundPath: (raw: string) => string | null;
    };

    const filePath = resolveBuiltinSoundPath("builtin://sub-drop.wav")!;
    const fileBytes = fs.readFileSync(filePath);
    const total = fileBytes.length;

    const fullRes = createAudioResponse(filePath, {
      method: "GET",
      headers: { get: () => null },
    });
    expect(fullRes.status).toBe(200);
    expect(fullRes.headers.get("Accept-Ranges")).toBe("bytes");
    expect(fullRes.headers.get("Content-Type")).toBe("audio/wav");
    expect(fullRes.headers.get("Content-Length")).toBe(String(total));
    expect(new Uint8Array(await fullRes.arrayBuffer())).toEqual(new Uint8Array(fileBytes));

    const sliceRes = createAudioResponse(filePath, {
      method: "GET",
      headers: { get: (name) => (name.toLowerCase() === "range" ? "bytes=0-99" : null) },
    });
    expect(sliceRes.status).toBe(206);
    expect(sliceRes.headers.get("Content-Range")).toBe(`bytes 0-99/${total}`);
    expect(sliceRes.headers.get("Content-Length")).toBe("100");
    expect(sliceRes.headers.get("Accept-Ranges")).toBe("bytes");
    expect(new Uint8Array(await sliceRes.arrayBuffer())).toEqual(
      new Uint8Array(fileBytes.subarray(0, 100))
    );

    const openRes = createAudioResponse(filePath, {
      method: "GET",
      headers: { get: (name) => (name.toLowerCase() === "range" ? "bytes=100-" : null) },
    });
    expect(openRes.status).toBe(206);
    expect(openRes.headers.get("Content-Range")).toBe(`bytes 100-${total - 1}/${total}`);
    expect(openRes.headers.get("Content-Length")).toBe(String(total - 100));
    expect(new Uint8Array(await openRes.arrayBuffer())).toEqual(
      new Uint8Array(fileBytes.subarray(100))
    );

    const suffixRes = createAudioResponse(filePath, {
      method: "GET",
      headers: { get: (name) => (name.toLowerCase() === "range" ? "bytes=-16" : null) },
    });
    expect(suffixRes.status).toBe(206);
    expect(suffixRes.headers.get("Content-Range")).toBe(
      `bytes ${total - 16}-${total - 1}/${total}`
    );
    expect(suffixRes.headers.get("Content-Length")).toBe("16");
    expect(new Uint8Array(await suffixRes.arrayBuffer())).toEqual(
      new Uint8Array(fileBytes.subarray(total - 16))
    );

    const badRangeRes = createAudioResponse(filePath, {
      method: "GET",
      headers: {
        get: (name) => (name.toLowerCase() === "range" ? `bytes=${total}-` : null),
      },
    });
    expect(badRangeRes.status).toBe(416);
    expect(badRangeRes.headers.get("Content-Range")).toBe(`bytes */${total}`);

    const headRes = createAudioResponse(filePath, {
      method: "HEAD",
      headers: { get: () => null },
    });
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get("Content-Length")).toBe(String(total));
    expect(headRes.body).toBeNull();
  });
});
