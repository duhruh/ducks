import { ThemeProvider } from "@mui/material/styles";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";
import { MidiProvider } from "../contexts/MidiContext";
import rootReducer from "../reducers";
import type { DucksState } from "../reducers/ducks";
import type { SettingsState } from "../reducers/settings";
import configureTheme from "../theme";
import GeneralSettings, { type GeneralSettingsProps } from "./GeneralSettings";

const baseSettings: SettingsState = {
  ducks: {
    exe: "C:/dev/audio/ducks/main.exe",
    configPath: "C:/dev/audio/ducks.toml",
    engineVariant: "native",
    autoStartEngine: true,
    onboardingCompleted: true,
    launchAtStartup: false,
    startMinimized: false,
    developerMode: false,
    logs: ["INFO server listening on 127.0.0.1:50051", "WARN buffer underrun"],
    endpoints: {
      audio: "127.0.0.1:50051",
      auth: "",
      graph: "",
    },
  },
  auth: {
    refreshBeforeTokenExpire: 60_000,
  },
};

const baseDucks: DucksState = {
  debug: false,
  isStarted: false,
  isRunning: false,
  audioDevices: [],
  currentAudioDevice: {
    type: "",
    name: "",
    inputDeviceName: "",
    outputDeviceName: "",
    bufferSize: 0,
    sampleRate: 0,
  },
};

function renderGeneralSettings(overrides: Partial<GeneralSettingsProps> = {}) {
  const props: GeneralSettingsProps = {
    settings: baseSettings,
    ducks: baseDucks,
    onClearDucksLogs: vi.fn(),
    onStart: vi.fn(),
    onStop: vi.fn(),
    onRestart: vi.fn(),
    updateProcessConfig: vi.fn(),
    onSetAutoStartEngine: vi.fn(),
    onSetLaunchAtStartup: vi.fn(),
    onSetStartMinimized: vi.fn(),
    ...overrides,
  };

  const store = configureStore({
    reducer: rootReducer,
    middleware: (g) => g({ serializableCheck: false }),
  });

  render(
    <Provider store={store}>
      <ThemeProvider theme={configureTheme()}>
        <MidiProvider>
          <GeneralSettings {...props} />
        </MidiProvider>
      </ThemeProvider>
    </Provider>
  );

  return props;
}

describe("GeneralSettings", () => {
  it("renders startup switches, auto-start engine toggle, and engine lifecycle buttons", () => {
    const props = renderGeneralSettings();

    expect(screen.getByTestId("system-startup-card")).toBeInTheDocument();
    expect(screen.getByTestId("settings-controls-card")).toBeInTheDocument();
    expect(
      screen.queryByTestId("general-grpc-endpoint-chip")
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByLabelText("Launch Ducks when Windows starts")
    );
    expect(props.onSetLaunchAtStartup).toHaveBeenCalledWith(true);

    fireEvent.click(
      screen.getByLabelText("Start minimized to system tray")
    );
    expect(props.onSetStartMinimized).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByLabelText("Auto-start engine on launch"));
    expect(props.onSetAutoStartEngine).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByTestId("start-ducks-button"));
    expect(props.updateProcessConfig).toHaveBeenCalledWith(
      "C:/dev/audio/ducks/main.exe",
      "C:/dev/audio/ducks.toml"
    );
    expect(props.onStart).toHaveBeenCalledTimes(1);
  });

  it("shows gRPC endpoint chip only when developerMode is enabled", () => {
    renderGeneralSettings({
      settings: {
        ...baseSettings,
        ducks: { ...baseSettings.ducks, developerMode: true },
      },
    });

    expect(
      screen.getByTestId("general-grpc-endpoint-chip")
    ).toHaveTextContent("127.0.0.1:50051");
  });

  it("keeps Engine Logs collapsed by default and expands to filter/clear logs", async () => {
    const props = renderGeneralSettings();

    expect(screen.getByTestId("engine-logs-card")).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Ducks engine logs")
    ).not.toBeInTheDocument();

    const toggle = screen.getByTestId("toggle-engine-logs");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByLabelText("Ducks engine logs")).toHaveTextContent(
      "INFO server listening on 127.0.0.1:50051"
    );

    fireEvent.change(screen.getByPlaceholderText("Filter logs..."), {
      target: { value: "underrun" },
    });
    expect(screen.getByLabelText("Ducks engine logs")).toHaveTextContent(
      "WARN buffer underrun"
    );
    expect(screen.getByLabelText("Ducks engine logs")).not.toHaveTextContent(
      "INFO server listening"
    );

    fireEvent.click(screen.getByTestId("clear-ducks-log-button"));
    expect(props.onClearDucksLogs).toHaveBeenCalledTimes(1);

    fireEvent.click(toggle);
    await waitFor(() => {
      expect(
        screen.queryByLabelText("Ducks engine logs")
      ).not.toBeInTheDocument();
    });
  });
});
