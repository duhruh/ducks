import { ThemeProvider } from "@mui/material/styles";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";
import rootReducer from "../reducers";
import configureServices from "../services/configureServices";
import { services } from "../store";
import configureTheme from "../theme";
import OnboardingWizard from "./OnboardingWizard";

function renderWizard(
  onClose = vi.fn(),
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

  render(
    <Provider store={store}>
      <ThemeProvider theme={configureTheme()}>
        <OnboardingWizard open onClose={onClose} />
      </ThemeProvider>
    </Provider>
  );

  return { store, onClose };
}

describe("OnboardingWizard", () => {
  it("supports Patchbay + Voicemeeter Insert flow, preset selection, and finishing", () => {
    const { store, onClose } = renderWizard(vi.fn(), {
      ducks: {
        isStarted: true,
        isRunning: false,
        audioDevices: [
          {
            type: "ASIO",
            name: "Voicemeeter Potato Insert Virtual ASIO",
            io: "INPUT",
            bufferSize: 512,
            sampleRate: 48000,
          },
          {
            type: "ASIO",
            name: "Voicemeeter Potato Insert Virtual ASIO",
            io: "OUTPUT",
            bufferSize: 512,
            sampleRate: 48000,
          },
        ],
        currentAudioDevice: {
          type: "",
          name: "",
          bufferSize: 0,
          sampleRate: 0,
        },
        debug: false,
      },
    });

    // Step 1: Auto-defaults to Patchbay FX Only when Voicemeeter Insert is detected
    expect(screen.getByText("Voicemeeter Insert ASIO")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("wizard-mode-patchbay"));
    fireEvent.click(screen.getByTestId("wizard-next-button"));

    // Step 2: Voicemeeter quick-pick & signal flow diagram
    expect(screen.getByTestId("signal-flow-patchbay-voicemeeter")).toBeInTheDocument();
    const vmBtn = screen.getByTestId("wizard-use-voicemeeter");
    fireEvent.click(vmBtn);

    // Step 3: Voice preset selection
    fireEvent.click(screen.getByTestId("wizard-next-button"));
    expect(screen.getByText("Pick Your Voice Sound")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("wizard-preset-clean-calls"));

    // Step 4: Review & Finish
    fireEvent.click(screen.getByTestId("wizard-next-button"));
    expect(screen.getByText("Ready to Go Live")).toBeInTheDocument();
    expect(screen.getByText("Windows Sound Settings")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("wizard-finish-button"));
    expect(store.getState().mixer.enabled).toBe(false);
    expect(store.getState().ducks.currentAudioDevice.name).toBe(
      "Voicemeeter Potato Insert Virtual ASIO"
    );
    expect(store.getState().ducks.currentAudioDevice.type).toBe("ASIO");
    expect(store.getState().settings.ducks.onboardingCompleted).toBe(true);
    expect(
      store.getState().dashboard.graphs.some(
        (g) => g.id === "Clean Calls & Discord"
      )
    ).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("wires Studio Mixer with ASIO mic + VB-CABLE A/B, applies Windows defaults, and supports Clean preset", async () => {
    const setDefaultSpy = vi
      .spyOn(services.audio, "SetSystemDefaultAudioDevice")
      .mockResolvedValue({
        applied: true,
        message: "Updated",
        defaults: {
          supported: true,
          defaultPlayback: "CABLE-A Input (VB-Audio Cable A)",
          defaultCommsPlayback: "CABLE-A Input (VB-Audio Cable A)",
          defaultRecording: "CABLE-B Output (VB-Audio Cable B)",
          defaultCommsRecording: "CABLE-B Output (VB-Audio Cable B)",
        },
      });
    vi.spyOn(services.audio, "ListAudioDevices").mockResolvedValue({
      devices: [
        { type: "ASIO", name: "Focusrite USB ASIO", io: "INPUT", bufferSize: 128, sampleRate: 48000 },
        { type: "ASIO", name: "Focusrite USB ASIO", io: "OUTPUT", bufferSize: 128, sampleRate: 48000 },
        { type: "Windows Audio", name: "Headphones (DAC)", io: "OUTPUT", bufferSize: 480, sampleRate: 48000 },
        { type: "Windows Audio", name: "CABLE-A Input (VB-Audio Cable A)", io: "OUTPUT", bufferSize: 480, sampleRate: 48000 },
        { type: "Windows Audio", name: "CABLE-A Output (VB-Audio Cable A)", io: "INPUT", bufferSize: 480, sampleRate: 48000 },
        { type: "Windows Audio", name: "CABLE-B Input (VB-Audio Cable B)", io: "OUTPUT", bufferSize: 480, sampleRate: 48000 },
        { type: "Windows Audio", name: "CABLE-B Output (VB-Audio Cable B)", io: "INPUT", bufferSize: 480, sampleRate: 48000 },
      ],
    });
    vi.spyOn(services.audio, "CurrentAudioDevice").mockResolvedValue({
      device: { type: "ASIO", name: "Focusrite USB ASIO", bufferSize: 128, sampleRate: 48000 },
    });
    vi.spyOn(services.audio, "GetVirtualDriverStatus").mockResolvedValue({
      driverInstalled: false,
      detectedVirtualDevices: [],
      sharedMemoryPrefix: "Global\\DucksVac_",
    });
    vi.spyOn(services.audio, "GetSystemDefaultAudioDevices").mockResolvedValue({
      supported: true,
      defaultPlayback: "Headphones (DAC)",
      defaultCommsPlayback: "Headphones (DAC)",
      defaultRecording: "Blue Yeti",
      defaultCommsRecording: "Blue Yeti",
    });
    vi.spyOn(services.audio, "SetMixerState").mockResolvedValue({
      state: { enabled: true, strips: [], buses: [] },
    });

    const { store, onClose } = renderWizard(vi.fn(), {
      ducks: {
        isStarted: true,
        isRunning: true,
        audioDevices: [],
        currentAudioDevice: { type: "", name: "", bufferSize: 0, sampleRate: 0 },
        debug: false,
      },
    });

    // Step 1: Wait for auto-scan and pick Studio Mixer mode
    expect(await screen.findByText(/2 Virtual Cables/i)).toBeInTheDocument();
    expect(screen.queryByText(/Ducks Microphone/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Ducks VAC/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("wizard-mode-mixer"));
    fireEvent.click(screen.getByTestId("wizard-next-button"));

    // Step 2: Enable 2-cable Full Desktop mode
    fireEvent.click(screen.getByTestId("wizard-mixer-desktop-toggle"));
    expect(screen.getByTestId("signal-flow-mixer-full-desktop")).toBeInTheDocument();
    expect(screen.getByTestId("wizard-mixer-desktop-cable-select")).toBeInTheDocument();

    // Step 3: Select Clean / No Voice FX
    fireEvent.click(screen.getByTestId("wizard-next-button"));
    fireEvent.click(screen.getByTestId("wizard-preset-none"));

    // Step 4: Apply Windows defaults & finish
    fireEvent.click(screen.getByTestId("wizard-next-button"));
    fireEvent.click(screen.getByTestId("wizard-apply-windows-defaults"));
    await waitFor(() => {
      expect(setDefaultSpy).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByTestId("wizard-finish-button"));
    const mixer = store.getState().mixer;
    expect(mixer.enabled).toBe(true);
    expect(mixer.strips.find((s) => s.id === "strip-mic")?.deviceName).toBe(
      "Focusrite USB ASIO"
    );
    expect(mixer.strips.find((s) => s.id === "strip-mic")?.graphId).toBe("");
    expect(mixer.strips.find((s) => s.sourceKind === "MIXER_SOURCE_SOUNDBOARD")).toBeDefined();
    expect(
      mixer.strips.find((s) => s.deviceName === "CABLE-A Output (VB-Audio Cable A)")
    ).toBeDefined();
    expect(mixer.buses.find((b) => b.id === "B1")?.deviceName).toBe(
      "CABLE-B Input (VB-Audio Cable B)"
    );
    expect(onClose).toHaveBeenCalledTimes(1);

    vi.restoreAllMocks();
  });

  it("shows VB-CABLE download helper and hides Ducks VAC wording when no virtual driver is installed", () => {
    renderWizard(vi.fn(), {
      ducks: {
        isStarted: true,
        isRunning: false,
        audioDevices: [
          { type: "Windows Audio", name: "USB Mic", io: "INPUT", bufferSize: 480, sampleRate: 48000 },
          { type: "Windows Audio", name: "Headphones", io: "OUTPUT", bufferSize: 480, sampleRate: 48000 },
        ],
        currentAudioDevice: { type: "", name: "", bufferSize: 0, sampleRate: 0 },
        debug: false,
      },
    });

    expect(screen.getByText("No virtual cable detected")).toBeInTheDocument();
    expect(screen.queryByText(/Ducks Microphone/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Ducks VAC/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("wizard-next-button"));
    expect(screen.getByTestId("wizard-no-cable-helper")).toBeInTheDocument();
    expect(screen.getByText(/Download VB-CABLE/i)).toBeInTheDocument();
  });

  it("marks onboarding completed and closes when skipped", () => {
    const { store, onClose } = renderWizard();

    fireEvent.click(screen.getByTestId("wizard-skip-button"));
    expect(store.getState().settings.ducks.onboardingCompleted).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
