import { ThemeProvider } from "@mui/material/styles";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import MidiPanel from "../components/MidiPanel";
import { MidiProvider, useMidiLearn } from "../contexts/MidiContext";
import rootReducer from "../reducers";
import configureServices from "../services/configureServices";
import { midiService } from "../services/MidiService";
import { services } from "../store";
import configureTheme from "../theme";
import Mixer from "./Mixer";

const MidiTestLauncher = () => {
  const { toggleMidiMapMode } = useMidiLearn();
  return (
    <button
      type="button"
      data-testid="test-midi-toggle"
      onClick={toggleMidiMapMode}
    >
      MIDI
    </button>
  );
};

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

  const renderResult = render(
    <Provider store={store}>
      <MemoryRouter>
        <ThemeProvider theme={configureTheme()}>
          <MidiProvider>
            <MidiTestLauncher />
            <MidiPanel />
            <Mixer />
          </MidiProvider>
        </ThemeProvider>
      </MemoryRouter>
    </Provider>
  );

  return { store, ...renderResult };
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
    // Built-in starter presets stay read-only templates and are not mutated into saved user chains.
    expect(
      store.getState().dashboard.graphs.some((g) => g.id === "Broadcast Voice")
    ).toBe(false);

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

      // Expand Virtual Audio & App Routing panel once async installer status resolves
      fireEvent.click(await screen.findByText("Virtual Audio & App Routing"));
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

  it("collapses and expands individual strips, buses, and sections via per-section Slim toggles", () => {
    const { store } = renderMixer();

    // Collapse single input strip -> hides pickers/MONO/SOLO, keeps route + mute
    expect(screen.getByTestId("strip-fx-select-strip-mic")).toBeInTheDocument();
    expect(screen.getByTestId("mono-strip-mic")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("toggle-collapse-strip-strip-mic"));
    expect(store.getState().mixer.collapsedStrips["strip-mic"]).toBe(true);
    expect(screen.queryByTestId("strip-fx-select-strip-mic")).not.toBeInTheDocument();
    expect(screen.queryByTestId("mono-strip-mic")).not.toBeInTheDocument();

    // Mute and route toggle still work while collapsed
    fireEvent.click(screen.getByTestId("route-strip-mic-A1"));
    expect(store.getState().mixer.strips[0].routes).not.toContain("A1");
    fireEvent.click(screen.getByTestId("mute-strip-mic"));
    expect(store.getState().mixer.strips[0].muted).toBe(true);

    // Re-expand single strip -> pickers return
    fireEvent.click(screen.getByTestId("toggle-collapse-strip-strip-mic"));
    expect(store.getState().mixer.collapsedStrips["strip-mic"]).toBe(false);
    expect(screen.getByTestId("strip-fx-select-strip-mic")).toBeInTheDocument();
    expect(screen.getByTestId("mono-strip-mic")).toBeInTheDocument();

    // Collapse single output bus -> hides Output Device select, keeps bus mute
    expect(screen.getByLabelText("A1 Output Device")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("toggle-collapse-bus-A1"));
    expect(store.getState().mixer.collapsedBuses.A1).toBe(true);
    expect(screen.queryByLabelText("A1 Output Device")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("bus-mute-A1"));
    expect(store.getState().mixer.buses[0].muted).toBe(true);

    // Re-expand single output bus
    fireEvent.click(screen.getByTestId("toggle-collapse-bus-A1"));
    expect(store.getState().mixer.collapsedBuses.A1).toBe(false);
    expect(screen.getByLabelText("A1 Output Device")).toBeInTheDocument();

    // Per-section Slim toggles act independently on Inputs vs Outputs
    const slimInputs = screen.getByTestId("toggle-collapse-all-inputs");
    const slimOutputs = screen.getByTestId("toggle-collapse-all-buses");
    expect(slimInputs).toHaveAttribute("aria-pressed", "false");
    expect(slimOutputs).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(slimInputs);
    expect(slimInputs).toHaveAttribute("aria-pressed", "true");
    expect(slimOutputs).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByTestId("strip-fx-select-strip-mic")).not.toBeInTheDocument();
    expect(screen.queryByTestId("strip-fx-select-strip-chat")).not.toBeInTheDocument();
    expect(screen.getByLabelText("A1 Output Device")).toBeInTheDocument();

    fireEvent.click(slimOutputs);
    expect(slimOutputs).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByLabelText("A1 Output Device")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("B2 Output Device")).not.toBeInTheDocument();

    // Expanding both restores all controls
    fireEvent.click(slimInputs);
    fireEvent.click(slimOutputs);
    expect(slimInputs).toHaveAttribute("aria-pressed", "false");
    expect(slimOutputs).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("strip-fx-select-strip-mic")).toBeInTheDocument();
    expect(screen.getByTestId("strip-fx-select-strip-chat")).toBeInTheDocument();
    expect(screen.getByLabelText("A1 Output Device")).toBeInTheDocument();
    expect(screen.getByLabelText("B2 Output Device")).toBeInTheDocument();
  });

  it("hides and shows input and output vertical faders independently", () => {
    const { store } = renderMixer();

    const toggleInputFaders = screen.getByTestId("toggle-input-faders");
    const toggleOutputFaders = screen.getByTestId("toggle-output-faders");
    expect(toggleInputFaders).toHaveAttribute("aria-pressed", "true");
    expect(toggleOutputFaders).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByLabelText("Stereo level meter")).toHaveLength(8);

    // Hide only output faders -> 4 input meters remain
    fireEvent.click(toggleOutputFaders);
    expect(store.getState().mixer.showOutputFaders).toBe(false);
    expect(store.getState().mixer.showInputFaders).toBe(true);
    expect(toggleOutputFaders).toHaveAttribute("aria-pressed", "false");
    expect(toggleInputFaders).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByLabelText("Stereo level meter")).toHaveLength(4);
    expect(screen.getByLabelText("A1 Gain")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("bus-mute-A1"));
    expect(store.getState().mixer.buses[0].muted).toBe(true);

    // Hide input faders too -> 0 vertical stereo meters remain
    fireEvent.click(toggleInputFaders);
    expect(store.getState().mixer.showInputFaders).toBe(false);
    expect(toggleInputFaders).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryAllByLabelText("Stereo level meter")).toHaveLength(0);
    expect(screen.getByLabelText("Mic 1 Gain")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("route-strip-mic-B1"));
    expect(store.getState().mixer.strips[0].routes).not.toContain("B1");
    fireEvent.click(screen.getByTestId("mono-strip-mic"));
    fireEvent.click(screen.getByTestId("solo-strip-mic"));
    fireEvent.click(screen.getByTestId("mute-strip-mic"));
    expect(store.getState().mixer.strips[0].mono).toBe(true);
    expect(store.getState().mixer.strips[0].solo).toBe(true);
    expect(store.getState().mixer.strips[0].muted).toBe(true);

    // Re-enable output faders only -> 4 output meters return
    fireEvent.click(toggleOutputFaders);
    expect(store.getState().mixer.showOutputFaders).toBe(true);
    expect(toggleOutputFaders).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByLabelText("Stereo level meter")).toHaveLength(4);

    // Re-enable input faders -> all 8 meters return
    fireEvent.click(toggleInputFaders);
    expect(store.getState().mixer.showInputFaders).toBe(true);
    expect(toggleInputFaders).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByLabelText("Stereo level meter")).toHaveLength(8);
  });

  it("persists slim and fader visibility states in Redux across remounts and handles legacy state", () => {
    const { store, unmount } = renderMixer();

    fireEvent.click(screen.getByTestId("toggle-collapse-strip-strip-mic"));
    fireEvent.click(screen.getByTestId("toggle-collapse-bus-A2"));
    fireEvent.click(screen.getByTestId("toggle-input-faders"));
    fireEvent.click(screen.getByTestId("toggle-output-faders"));

    expect(store.getState().mixer.collapsedStrips["strip-mic"]).toBe(true);
    expect(store.getState().mixer.collapsedBuses.A2).toBe(true);
    expect(store.getState().mixer.showInputFaders).toBe(false);
    expect(store.getState().mixer.showOutputFaders).toBe(false);

    unmount();

    // Remount against the same store to simulate navigation / rehydration
    const remounted = render(
      <Provider store={store}>
        <MemoryRouter>
          <ThemeProvider theme={configureTheme()}>
            <Mixer />
          </ThemeProvider>
        </MemoryRouter>
      </Provider>
    );

    expect(screen.queryByTestId("strip-fx-select-strip-mic")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("A2 Output Device")).not.toBeInTheDocument();
    expect(screen.getByTestId("toggle-input-faders")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("toggle-output-faders")).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryAllByLabelText("Stereo level meter")).toHaveLength(0);

    remounted.unmount();

    // Legacy persisted mixer state missing the 4 new UI layout fields
    const legacyState = {
      mixer: {
        enabled: false,
        strips: store.getState().mixer.strips,
        buses: store.getState().mixer.buses,
        runningApps: [],
      },
    } as never;
    const legacy = renderMixer(legacyState);
    expect(legacy.getByTestId("toggle-input-faders")).toHaveAttribute("aria-pressed", "true");
    expect(legacy.getByTestId("toggle-output-faders")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(legacy.getByTestId("toggle-collapse-strip-strip-mic"));
    fireEvent.click(legacy.getByTestId("toggle-collapse-bus-A1"));
    expect(legacy.store.getState().mixer.collapsedStrips["strip-mic"]).toBe(true);
    expect(legacy.store.getState().mixer.collapsedBuses.A1).toBe(true);
  });

  it("supports unified Simple/Advanced MIDI Learn for faders and trigger pads (Toggle & Hold)", async () => {
    const { store } = renderMixer();

    // Open global MIDI panel (Simple mode by default: no raw Ch/CC dropdowns)
    fireEvent.click(screen.getByTestId("test-midi-toggle"));
    expect(screen.getByTestId("global-midi-panel")).toBeInTheDocument();
    expect(screen.queryByTestId("midi-live-monitor")).not.toBeInTheDocument();

    // Bind A1 gain fader to a simulated Nano Slider (CC 7)
    fireEvent.click(screen.getByTestId("midi-bind-bus:A1:gain"));
    expect(screen.getByTestId("midi-bind-bus:A1:gain")).toHaveTextContent("Move slider...");
    midiService.handleIncomingMessage(
      new Uint8Array([0xb0, 7, 127]),
      "Nano Slider"
    );

    await waitFor(() => {
      expect(store.getState().midi.mappings["bus:A1:gain"]).toMatchObject({
        deviceName: "Nano Slider",
        channel: 0,
        kind: "cc",
        control: 7,
        minValue: -60,
        maxValue: 12,
        enabled: true,
      });
    });

    // In Simple mode, shows friendly name without CC jargon or Advanced controls
    expect(screen.getByTestId("midi-bind-bus:A1:gain")).toHaveTextContent("Nano Slider");
    expect(screen.queryByTestId("midi-mapping-channel-bus:A1:gain")).not.toBeInTheDocument();
    expect(screen.queryByTestId("midi-mapping-maxdb-bus:A1:gain")).not.toBeInTheDocument();

    // Click Mic 1 Mute button while in MIDI Learn mode -> captures Note pad (Toggle / Hold)
    fireEvent.click(screen.getByTestId("mute-strip-mic"));
    expect(store.getState().mixer.strips[0].muted).toBe(false); // intercepted!
    midiService.handleIncomingMessage(
      new Uint8Array([0x99, 36, 120]),
      "MPK Mini"
    );
    await waitFor(() => {
      expect(store.getState().midi.mappings["strip:strip-mic:mute"]).toMatchObject({
        deviceName: "MPK Mini",
        channel: 9,
        kind: "note",
        control: 36,
        triggerMode: "toggle",
        enabled: true,
      });
    });

    // Switch pad behavior to Hold right in Simple mode
    fireEvent.click(screen.getByTestId("midi-mapping-mode-hold-strip:strip-mic:mute"));
    expect(store.getState().midi.mappings["strip:strip-mic:mute"].triggerMode).toBe("hold");

    // Toggle Advanced mode -> reveals raw CC/Note codes, Ch selector, 0/+12 dB, Invert, Live Monitor
    fireEvent.click(screen.getByTestId("midi-advanced-toggle"));
    expect(store.getState().midi.advancedMode).toBe(true);
    expect(screen.getByTestId("midi-live-monitor")).toBeInTheDocument();
    expect(screen.getByTestId("midi-mapping-maxdb-bus:A1:gain")).toBeInTheDocument();
    expect(screen.getByTestId("midi-mapping-invert-strip:strip-mic:mute")).toBeInTheDocument();

    // Toggle max dB (+12 dB default -> 0 dB unity cap) and reassign bus:A1:gain -> bus:A2:gain
    fireEvent.click(screen.getByTestId("midi-mapping-maxdb-bus:A1:gain"));
    expect(store.getState().midi.mappings["bus:A1:gain"].maxValue).toBe(0);
    const targetSelect = screen.getByTestId("midi-mapping-target-bus:A1:gain");
    fireEvent.mouseDown(targetSelect.querySelector('[role="combobox"]') as Element);
    fireEvent.click(await screen.findByText("Output: A2 Speakers"));
    expect(store.getState().midi.mappings["bus:A1:gain"]).toBeUndefined();
    expect(store.getState().midi.mappings["bus:A2:gain"]?.control).toBe(7);

    // Global enable switch pauses MIDI without deleting mappings
    const globalSwitch = screen
      .getByTestId("midi-global-enable-switch")
      .querySelector("input") as HTMLInputElement;
    fireEvent.click(globalSwitch);
    expect(store.getState().midi.enabled).toBe(false);
    expect(store.getState().midi.mappings["bus:A2:gain"]).toBeDefined();

    // Delete mapping cleanly
    fireEvent.click(screen.getByTestId("midi-mapping-delete-bus:A2:gain"));
    expect(store.getState().midi.mappings["bus:A2:gain"]).toBeUndefined();
  });

  it("binds keyboard hotkeys to Mixer buttons and Global Voice quick chips", async () => {
    const { store } = renderMixer();

    // Open Controls & Hotkeys panel
    fireEvent.click(screen.getByTestId("test-midi-toggle"));
    expect(screen.getByTestId("global-midi-panel")).toBeInTheDocument();
    expect(screen.getByTestId("controls-voice-actions")).toBeInTheDocument();

    // Click Mic 1 MUTE in Controls mode and bind Ctrl+Shift+M
    fireEvent.click(screen.getByTestId("mute-strip-mic"));
    expect(store.getState().mixer.strips[0].muted).toBe(false);
    fireEvent.keyDown(window, {
      key: "m",
      code: "KeyM",
      keyCode: 77,
      ctrlKey: true,
      shiftKey: true,
    });

    const micHotkey = store.getState().midi.hotkeys?.["strip:strip-mic:mute"];
    expect(micHotkey).toBeDefined();
    expect(micHotkey?.binding.sequence).toBe("Control+Shift+m");
    expect(micHotkey?.triggerMode).toBe("toggle");
    expect(
      screen.getByTestId("hotkey-mapping-row-strip:strip-mic:mute")
    ).toBeInTheDocument();

    // Switch hotkey mode to Hold
    const modeGroup = screen.getByTestId(
      "hotkey-mapping-mode-strip:strip-mic:mute"
    );
    fireEvent.click(within(modeGroup).getByText("Hold"));
    expect(
      store.getState().midi.hotkeys?.["strip:strip-mic:mute"]?.triggerMode
    ).toBe("hold");

    // Bind Global Voice Mute chip with F9
    fireEvent.click(screen.getByTestId("controls-quick-voice:mute"));
    fireEvent.keyDown(window, {
      key: "F9",
      code: "F9",
      keyCode: 120,
    });
    expect(store.getState().midi.hotkeys?.["voice:mute"]?.binding.sequence).toBe(
      "F9"
    );

    // Delete Mic 1 mute hotkey cleanly
    fireEvent.click(
      screen.getByTestId("hotkey-mapping-delete-strip:strip-mic:mute")
    );
    expect(
      store.getState().midi.hotkeys?.["strip:strip-mic:mute"]
    ).toBeUndefined();
  });

  it("hides Ducks VAC wording when not installed and exposes live per-app & Windows default controls", async () => {
    const routeAppSpy = vi
      .spyOn(services.audio, "RouteAppToDevice")
      .mockResolvedValue({
        applied: true,
        message: "Routed app output to CABLE-A Input.",
      });
    const setDefaultSpy = vi
      .spyOn(services.audio, "SetSystemDefaultAudioDevice")
      .mockResolvedValue({
        applied: true,
        message: "Updated Windows default device.",
        defaults: {
          supported: true,
          defaultPlayback: "CABLE-A Input",
          defaultCommsPlayback: "Headphones",
          defaultRecording: "USB Mic",
          defaultCommsRecording: "USB Mic",
        },
      });
    vi.spyOn(services.audio, "ListAudioDevices").mockResolvedValue({
      devices: [
        { type: "Windows Audio", name: "USB Mic", io: "INPUT", bufferSize: 480, sampleRate: 48000 },
        { type: "Windows Audio", name: "Headphones", io: "OUTPUT", bufferSize: 480, sampleRate: 48000 },
        { type: "Windows Audio", name: "CABLE-A Input", io: "OUTPUT", bufferSize: 480, sampleRate: 48000 },
      ],
    });
    vi.spyOn(services.audio, "ListAudioApps").mockResolvedValue({
      apps: [
        {
          pid: 9001,
          processName: "Spotify.exe",
          displayName: "Spotify",
          currentOutputDevice: "Headphones",
          persistedOutputDevice: "",
        },
      ],
    });
    vi.spyOn(services.audio, "GetVirtualDriverStatus").mockResolvedValue({
      driverInstalled: false,
      detectedVirtualDevices: [],
      sharedMemoryPrefix: "Global\\DucksVac_",
    });
    vi.spyOn(services.audio, "GetSystemDefaultAudioDevices").mockResolvedValue({
      supported: true,
      defaultPlayback: "Headphones",
      defaultCommsPlayback: "Headphones",
      defaultRecording: "USB Mic",
      defaultCommsRecording: "USB Mic",
    });
    vi.spyOn(services.audio, "StreamMixerMeters").mockImplementation(() => {});
    vi.spyOn(services.audio, "StreamMixerMetersStop").mockImplementation(() => {});

    renderMixer({
      ducks: {
        isStarted: true,
        isRunning: true,
        audioDevices: [],
        currentAudioDevice: { type: "Windows Audio", name: "USB Mic", bufferSize: 480, sampleRate: 48000 },
        debug: false,
      },
    });

    // Header shows Windows Audio Routing (NOT Virtual Driver / Test Signing / Ducks VAC)
    expect(await screen.findByText("Windows Audio Routing")).toBeInTheDocument();
    expect(screen.queryByText(/No Virtual Driver Yet/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Test Signing Needed/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Windows Audio Routing"));
    expect(await screen.findByTestId("per-app-routing-card")).toBeInTheDocument();
    expect(screen.queryByTestId("ducks-vac-controls")).not.toBeInTheDocument();
    expect(screen.queryByText(/Ducks Microphone/i)).not.toBeInTheDocument();

    // Change Spotify's output device via per-app routing dropdown
    const appSelect = screen.getByTestId("per-app-route-select-9001");
    fireEvent.mouseDown(appSelect.querySelector('[role="combobox"]') as Element);
    fireEvent.click(await screen.findByRole("option", { name: "CABLE-A Input" }));
    await waitFor(() => {
      expect(routeAppSpy).toHaveBeenCalledWith({
        pid: 9001,
        deviceName: "CABLE-A Input",
      });
    });

    // Change Windows Default Playback via inline dropdown
    const pbSelect = screen.getByTestId(
      "windows-default-select-SYSTEM_DEFAULT_PLAYBACK"
    );
    fireEvent.mouseDown(pbSelect.querySelector('[role="combobox"]') as Element);
    fireEvent.click(await screen.findByRole("option", { name: "CABLE-A Input" }));
    await waitFor(() => {
      expect(setDefaultSpy).toHaveBeenCalledWith({
        role: "SYSTEM_DEFAULT_PLAYBACK",
        deviceName: "CABLE-A Input",
      });
    });

    vi.restoreAllMocks();
  });
});
