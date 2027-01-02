import { ThemeProvider } from "@mui/material/styles";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { MidiProvider } from "../contexts/MidiContext";
import rootReducer from "../reducers";
import configureServices from "../services/configureServices";
import { soundboardEngine } from "../services/SoundboardEngine";
import { services } from "../store";
import configureTheme from "../theme";
import type { DucksRpcError } from "../types/ducksApi";
import Soundboard from "./Soundboard";

function renderSoundboard(
  preloadedState?: Partial<ReturnType<typeof rootReducer>>
) {
  const customServices = configureServices({
    auth: { endpoint: "http://127.0.0.1:8081", token: "" },
    graph: { endpoint: "http://127.0.0.1:8081", token: "" },
    keybindings: {},
  });

  const store = configureStore({
    reducer: rootReducer,
    middleware: (g) =>
      g({
        serializableCheck: false,
        thunk: { extraArgument: { services: customServices } },
      }),
    preloadedState: preloadedState as never,
  });

  const result = render(
    <Provider store={store}>
      <MemoryRouter>
        <ThemeProvider theme={configureTheme()}>
          <MidiProvider>
            <Soundboard />
          </MidiProvider>
        </ThemeProvider>
      </MemoryRouter>
    </Provider>
  );

  return { store, ...result };
}

describe("Soundboard container", () => {
  it("renders built-in sounds before custom sounds with a BUILT-IN badge", () => {
    renderSoundboard({
      soundboard: {
        sounds: [
          {
            uuid: "custom-1",
            name: "My Song.mp3",
            path: "C:\\audio\\my-song.mp3",
            volume: 0.7,
          },
          {
            uuid: "default-sound-ping",
            name: "Ping",
            path: "builtin://ping.wav",
            volume: 0.8,
          },
          {
            uuid: "custom-2",
            name: "Horn.wav",
            path: "C:\\audio\\horn.wav",
            volume: 0.6,
          },
          {
            uuid: "default-sound-sub-drop",
            name: "Sub Drop",
            path: "builtin://sub-drop.wav",
            volume: 0.8,
          },
        ],
        defaultsSeeded: true,
        keyMap: {},
        playbackDevice: "",
        devices: [],
      },
    });

    const triggers = screen.getAllByRole("button", { name: /^Trigger / });
    expect(triggers.map((el) => el.getAttribute("aria-label"))).toEqual([
      "Trigger Ping",
      "Trigger Sub Drop",
      "Trigger My Song",
      "Trigger Horn",
    ]);

    const badges = screen.getAllByTestId("builtin-sound-badge");
    expect(badges).toHaveLength(2);
    expect(badges[0]).toHaveTextContent("BUILT-IN");
    expect(badges[1]).toHaveTextContent("BUILT-IN");
  });

  it("keeps built-in sounds first while filtering and matches built-in/default keywords", () => {
    renderSoundboard({
      soundboard: {
        sounds: [
          {
            uuid: "custom-1",
            name: "My Song.mp3",
            path: "C:\\audio\\my-song.mp3",
            volume: 0.7,
          },
          {
            uuid: "default-sound-ping",
            name: "Ping",
            path: "builtin://ping.wav",
            volume: 0.8,
          },
          {
            uuid: "default-sound-rimshot",
            name: "Rimshot",
            path: "builtin://rimshot.wav",
            volume: 0.8,
          },
        ],
        defaultsSeeded: true,
        keyMap: {},
        playbackDevice: "",
        devices: [],
      },
    });

    const input = screen.getByPlaceholderText("Filter clips...");
    fireEvent.change(input, { target: { value: "built-in" } });
    let triggers = screen.getAllByRole("button", { name: /^Trigger / });
    expect(triggers.map((el) => el.getAttribute("aria-label"))).toEqual([
      "Trigger Ping",
      "Trigger Rimshot",
    ]);

    fireEvent.change(input, { target: { value: "default" } });
    triggers = screen.getAllByRole("button", { name: /^Trigger / });
    expect(triggers.map((el) => el.getAttribute("aria-label"))).toEqual([
      "Trigger Ping",
      "Trigger Rimshot",
    ]);
  });

  it("disables native sync when StreamMixerMeters reports error or end", () => {
    const capturedCallbacks: {
      onError?: (err: DucksRpcError) => void;
      onEnd?: () => void;
    } = {};

    const regSpy = vi
      .spyOn(services.audio, "registerMixerMeterCallbacks")
      .mockImplementation((cbs) => {
        capturedCallbacks.onError = cbs.onError;
        capturedCallbacks.onEnd = cbs.onEnd;
      });
    const startSpy = vi
      .spyOn(services.audio, "StreamMixerMeters")
      .mockImplementation(() => {});
    const stopSpy = vi
      .spyOn(services.audio, "StreamMixerMetersStop")
      .mockImplementation(() => {});
    const syncSpy = vi.spyOn(soundboardEngine, "setNativeSyncActive");

    const { unmount } = renderSoundboard({
      ducks: {
        isStarted: true,
        isRunning: true,
        audioDevices: [],
        currentAudioDevice: {
          type: "Windows Audio",
          name: "Mic USB",
          bufferSize: 480,
          sampleRate: 48000,
        },
        debug: false,
      },
      mixer: {
        enabled: true,
        runningApps: [],
        layoutMode: "side-by-side",
        collapsedStrips: {},
        collapsedBuses: {},
        showInputFaders: true,
        showOutputFaders: true,
        midiEnabled: false,
        midiBindings: {},
        strips: [
          {
            id: "strip-sb",
            name: "Soundboard",
            sourceKind: "MIXER_SOURCE_SOUNDBOARD",
            deviceType: "Windows Audio",
            deviceName: "",
            appPid: 0,
            appName: "",
            gainDb: 0,
            muted: false,
            solo: false,
            mono: false,
            routes: ["A1"],
            graphId: "",
            fxBypass: false,
          },
        ],
        buses: [
          {
            id: "A1",
            name: "Headphones",
            deviceType: "Windows Audio",
            deviceName: "",
            gainDb: 0,
            muted: false,
          },
        ],
      },
    });

    expect(syncSpy).toHaveBeenCalledWith(true);
    syncSpy.mockClear();

    capturedCallbacks.onError?.({ code: "INTERNAL", message: "stream dropped" });
    expect(syncSpy).toHaveBeenCalledWith(false);

    syncSpy.mockClear();
    capturedCallbacks.onEnd?.();
    expect(syncSpy).toHaveBeenCalledWith(false);

    unmount();
    regSpy.mockRestore();
    startSpy.mockRestore();
    stopSpy.mockRestore();
    syncSpy.mockRestore();
  });
});
