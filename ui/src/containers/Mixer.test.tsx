import { ThemeProvider } from "@mui/material/styles";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import rootReducer from "../reducers";
import configureServices from "../services/configureServices";
import { services } from "../store";
import configureTheme from "../theme";
import Mixer from "./Mixer";

function renderMixer(preloadedState?: Partial<ReturnType<typeof rootReducer>>) {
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

  render(
    <Provider store={store}>
      <MemoryRouter>
        <ThemeProvider theme={configureTheme()}>
          <Mixer />
        </ThemeProvider>
      </MemoryRouter>
    </Provider>
  );

  return { store };
}

describe("Mixer container", () => {
  it("switches strip source to App, toggles routes, mono/solo/mute, assigns FX preset, and invokes SetMixerState", async () => {
    const setMixerSpy = vi
      .spyOn(services.audio, "SetMixerState")
      .mockResolvedValue({
        state: { enabled: true, strips: [], buses: [] },
      });
    vi.spyOn(services.audio, "ListAudioDevices").mockResolvedValue({
      devices: [
        {
          type: "Windows Audio",
          name: "Mic USB",
          io: "INPUT",
          bufferSize: 480,
          sampleRate: 48000,
        },
        {
          type: "Windows Audio",
          name: "Headphones",
          io: "OUTPUT",
          bufferSize: 480,
          sampleRate: 48000,
        },
      ],
    });
    vi.spyOn(services.audio, "ListAudioApps").mockResolvedValue({
      apps: [
        { pid: 4242, processName: "Discord.exe", displayName: "Discord" },
      ],
    });
    vi.spyOn(services.audio, "GetVirtualDriverStatus").mockResolvedValue({
      driverInstalled: true,
      detectedVirtualDevices: ["Ducks Microphone", "Ducks Game"],
      sharedMemoryPrefix: "Global\\DucksVac_",
    });
    vi.spyOn(services.audio, "CreateGraph").mockResolvedValue({
      graph: { id: "Broadcast Voice", nodes: [], connections: [] },
    });
    vi.spyOn(services.audio, "StreamMixerMeters").mockImplementation(() => {});
    vi.spyOn(services.audio, "StreamMixerMetersStop").mockImplementation(
      () => {}
    );

    const { store } = renderMixer({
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
    });

    await waitFor(() => {
      expect(store.getState().mixer.runningApps).toHaveLength(1);
    });

    // Switch strip-mic to Soundboard source then back to App mode
    fireEvent.click(screen.getByTestId("strip-source-soundboard-strip-mic"));
    expect(store.getState().mixer.strips[0].sourceKind).toBe(
      "MIXER_SOURCE_SOUNDBOARD"
    );
    expect(await screen.findByText("Ducks VAC Installed")).toBeInTheDocument();

    // Switch strip-mic to App mode
    fireEvent.click(screen.getByTestId("strip-source-app-strip-mic"));
    expect(store.getState().mixer.strips[0].sourceKind).toBe(
      "MIXER_SOURCE_APP"
    );

    // Toggle B1 route off then back on
    fireEvent.click(screen.getByTestId("route-strip-mic-B1"));
    expect(store.getState().mixer.strips[0].routes).not.toContain("B1");
    fireEvent.click(screen.getByTestId("route-strip-mic-B1"));
    expect(store.getState().mixer.strips[0].routes).toContain("B1");

    // Toggle MONO, SOLO, MUTE
    fireEvent.click(screen.getByTestId("mono-strip-mic"));
    fireEvent.click(screen.getByTestId("solo-strip-mic"));
    fireEvent.click(screen.getByTestId("mute-strip-mic"));
    expect(store.getState().mixer.strips[0].mono).toBe(true);
    expect(store.getState().mixer.strips[0].solo).toBe(true);
    expect(store.getState().mixer.strips[0].muted).toBe(true);

    // Assign Broadcast Voice starter FX preset
    const fxSelect = screen.getByTestId("strip-fx-select-strip-mic");
    fireEvent.mouseDown(fxSelect.querySelector('[role="combobox"]') as Element);
    fireEvent.click(await screen.findByText("Broadcast Voice (Preset)"));
    expect(store.getState().mixer.strips[0].graphId).toBe("Broadcast Voice");
    expect(
      store.getState().dashboard.graphs.some((g) => g.id === "Broadcast Voice")
    ).toBe(true);

    // Enable Mixer Live -> calls SetMixerState
    fireEvent.click(screen.getByLabelText("Enable Mixer"));
    await waitFor(() => {
      expect(setMixerSpy).toHaveBeenCalled();
    });
    expect(store.getState().mixer.enabled).toBe(true);

    vi.restoreAllMocks();
  });

  it("shows Ducks Virtual endpoints, applies recommended routing, and triggers driver install", async () => {
    vi.spyOn(services.audio, "SetMixerState").mockResolvedValue({
      state: { enabled: false, strips: [], buses: [] },
    });
    vi.spyOn(services.audio, "ListAudioDevices").mockResolvedValue({
      devices: [],
    });
    vi.spyOn(services.audio, "ListAudioApps").mockResolvedValue({
      apps: [],
    });
    vi.spyOn(services.audio, "GetVirtualDriverStatus").mockResolvedValue({
      driverInstalled: false,
      detectedVirtualDevices: [],
      sharedMemoryPrefix: "Global\\DucksVac_",
    });
    vi.spyOn(services.audio, "StreamMixerMeters").mockImplementation(() => {});
    vi.spyOn(services.audio, "StreamMixerMetersStop").mockImplementation(
      () => {}
    );

    let isInstalled = false;
    const installMock = vi.fn().mockImplementation(async () => {
      isInstalled = true;
      return {
        ok: true,
        code: "INSTALLED",
        message: "Ducks Virtual Audio Driver installed successfully.",
      };
    });
    const getStatusMock = vi.fn().mockImplementation(async () => ({
      ok: true,
      driverInstalled: isInstalled,
      deviceNodePresent: isInstalled,
      deviceStatus: 0,
      problemCode: 0,
      testSigningEnabled: true,
      secureBootEnabled: false,
      isElevated: false,
      packageFound: true,
      packageSignature: "test" as const,
      endpoints: [
        "Ducks Microphone",
        "Ducks Game",
        "Ducks Chat",
        "Ducks Media",
        "Ducks Stream",
      ],
    }));

    window.ducksApi = {
      keybinding: {
        register: vi.fn(),
        unregister: vi.fn(),
        unregisterAll: vi.fn(),
        onEvent: vi.fn(() => () => {}),
      },
      virtualDriver: {
        getStatus: getStatusMock,
        install: installMock,
        uninstall: vi.fn(),
      },
    } as never;

    try {
      const { store } = renderMixer({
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
      });

      // Expand Virtual Audio & App Routing panel
      fireEvent.click(screen.getByText("Virtual Audio & App Routing"));
      const installBtn = await screen.findByTestId("virtual-driver-install");
      fireEvent.click(installBtn);

      await waitFor(() => {
        expect(installMock).toHaveBeenCalledTimes(1);
      });

      // After install status refreshes, Apply Recommended Routing maps B1 & B2
      const routeBtn = await screen.findByTestId("virtual-apply-recommended");
      fireEvent.click(routeBtn);

      const b1 = store.getState().mixer.buses.find((b) => b.id === "B1");
      const b2 = store.getState().mixer.buses.find((b) => b.id === "B2");
      expect(b1?.deviceType).toBe("Ducks Virtual");
      expect(b1?.deviceName).toBe("Ducks Microphone");
      expect(b2?.deviceType).toBe("Ducks Virtual");
      expect(b2?.deviceName).toBe("Ducks Stream");
    } finally {
      delete window.ducksApi;
      vi.restoreAllMocks();
    }
  });
});
