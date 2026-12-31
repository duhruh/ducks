import { ThemeProvider } from "@mui/material/styles";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it, vi } from "vitest";
import rootReducer from "../reducers";
import type { DucksState } from "../reducers/ducks";
import type { SettingsState } from "../reducers/settings";
import configureTheme from "../theme";
import type { EngineDefaults } from "../types/ducksApi";
import DuckSettings, { type DuckSettingsProps } from "./DuckSettings";

const baseSettings: SettingsState = {
  ducks: {
    exe: "C:/dev/audio/ducks/main.exe",
    configPath: "C:/dev/audio/ducks.toml",
    engineVariant: "juce",
    autoStartEngine: true,
    onboardingCompleted: true,
    launchAtStartup: false,
    startMinimized: false,
    developerMode: false,
    logs: [],
    endpoints: {
      audio: "127.0.0.1:50051",
      auth: "http://127.0.0.1:8081",
      graph: "http://127.0.0.1:8081",
    },
  },
  auth: {
    refreshBeforeTokenExpire: 60_000,
  },
};

const devSettings: SettingsState = {
  ...baseSettings,
  ducks: {
    ...baseSettings.ducks,
    developerMode: true,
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

function stubEngineDefaults(defaults: EngineDefaults) {
  window.ducksApi = {
    platform: { getPlatform: () => "win32" },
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
      call: vi.fn(async () => ({ error: null, response: null })),
      startStream: vi.fn(() => () => {}),
    },
    process: {
      start: vi.fn(),
      kill: vi.fn(),
      isRunning: vi.fn(() => false),
      getDefaults: vi.fn(() => defaults),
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
}

function renderDuckSettings(overrides: Partial<DuckSettingsProps> = {}) {
  const props: DuckSettingsProps = {
    settings: baseSettings,
    ducks: baseDucks,
    onClearDucksLogs: vi.fn(),
    onStart: vi.fn(),
    onStop: vi.fn(),
    onRestart: vi.fn(),
    updateProcessConfig: vi.fn(),
    initializeClient: vi.fn(),
    onSetExe: vi.fn(),
    onSetConfigPath: vi.fn(),
    onSelectEngineVariant: vi.fn(),
    onSetAudioEndpoint: vi.fn(),
    ...overrides,
  };

  const store = configureStore({
    reducer: rootReducer,
    middleware: (g) => g({ serializableCheck: false }),
  });

  render(
    <Provider store={store}>
      <ThemeProvider theme={configureTheme()}>
        <DuckSettings {...props} />
      </ThemeProvider>
    </Provider>
  );

  return props;
}

describe("DuckSettings Engine Backend switcher", () => {
  afterEach(() => {
    delete window.ducksApi;
  });

  it("hides the engine backend switcher when developerMode is false even when both engines exist", () => {
    stubEngineDefaults({
      exe: "C:/dev/audio/ducks/main.exe",
      configPath: "C:/dev/audio/ducks.toml",
      isBundled: false,
      engines: {
        juce: "C:/dev/audio/ducks/main.exe",
        native: "C:/dev/audio/native/main.exe",
        activeDefault: "juce",
      },
    });

    renderDuckSettings({
      settings: baseSettings,
      ducks: { ...baseDucks, isStarted: true, isRunning: true },
    });

    expect(
      screen.queryByTestId("engine-variant-switcher")
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("engine-variant-juce")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("engine-variant-native")
    ).not.toBeInTheDocument();
  });

  it("switches to native engine, updates executable path, and restarts when running (developerMode on)", () => {
    stubEngineDefaults({
      exe: "C:/dev/audio/ducks/main.exe",
      configPath: "C:/dev/audio/ducks.toml",
      isBundled: false,
      engines: {
        juce: "C:/dev/audio/ducks/main.exe",
        native: "C:/dev/audio/native/main.exe",
        activeDefault: "juce",
      },
    });

    const props = renderDuckSettings({
      settings: devSettings,
      ducks: { ...baseDucks, isStarted: true, isRunning: true },
    });

    expect(screen.getByTestId("engine-variant-switcher")).toBeInTheDocument();
    expect(screen.getByTestId("engine-variant-juce")).toBeInTheDocument();
    const nativeButton = screen.getByTestId("engine-variant-native");
    expect(nativeButton).toBeInTheDocument();

    fireEvent.click(nativeButton);

    expect(props.onSelectEngineVariant).toHaveBeenCalledWith("native");
    expect(props.onSetExe).toHaveBeenCalledWith("C:/dev/audio/native/main.exe");
    expect(props.updateProcessConfig).toHaveBeenCalledWith(
      "C:/dev/audio/native/main.exe",
      "C:/dev/audio/ducks.toml"
    );
    expect(props.onRestart).toHaveBeenCalledTimes(1);
  });

  it("updates executable path without restarting when engine is stopped", () => {
    stubEngineDefaults({
      exe: "C:/dev/audio/ducks/main.exe",
      configPath: "C:/dev/audio/ducks.toml",
      isBundled: false,
      engines: {
        juce: "C:/dev/audio/ducks/main.exe",
        native: "C:/dev/audio/native/main.exe",
        activeDefault: "juce",
      },
    });

    const props = renderDuckSettings({
      settings: devSettings,
      ducks: { ...baseDucks, isStarted: false, isRunning: false },
    });

    fireEvent.click(screen.getByTestId("engine-variant-native"));

    expect(props.onSelectEngineVariant).toHaveBeenCalledWith("native");
    expect(props.onSetExe).toHaveBeenCalledWith("C:/dev/audio/native/main.exe");
    expect(props.updateProcessConfig).toHaveBeenCalledWith(
      "C:/dev/audio/native/main.exe",
      "C:/dev/audio/ducks.toml"
    );
    expect(props.onRestart).not.toHaveBeenCalled();
  });

  it("shows the engine backend switcher in packaged production builds when developerMode is on and both engines are bundled", () => {
    stubEngineDefaults({
      exe: "C:/Program Files/Ducks/resources/bin/ducks-engine.exe",
      configPath: "C:/Users/dev/AppData/Roaming/Ducks/ducks.toml",
      isBundled: true,
      engines: {
        native: "C:/Program Files/Ducks/resources/bin/ducks-engine.exe",
        juce: "C:/Program Files/Ducks/resources/bin/ducks-engine-legacy.exe",
        activeDefault: "native",
      },
    });

    const props = renderDuckSettings({
      settings: {
        ...devSettings,
        ducks: {
          ...devSettings.ducks,
          engineVariant: "native",
          exe: "C:/Program Files/Ducks/resources/bin/ducks-engine.exe",
        },
      },
      ducks: { ...baseDucks, isStarted: true, isRunning: true },
    });

    const nativeBtn = screen.getByTestId("engine-variant-native");
    const legacyBtn = screen.getByTestId("engine-variant-juce");
    expect(nativeBtn).toHaveAttribute("aria-pressed", "true");
    expect(legacyBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(legacyBtn);

    expect(props.onSelectEngineVariant).toHaveBeenCalledWith("juce");
    expect(props.onSetExe).toHaveBeenCalledWith(
      "C:/Program Files/Ducks/resources/bin/ducks-engine-legacy.exe"
    );
    expect(props.onRestart).toHaveBeenCalledTimes(1);
  });

  it("hides the engine backend switcher in packaged mode when only one engine is bundled", () => {
    stubEngineDefaults({
      exe: "C:/Program Files/Ducks/resources/bin/ducks-engine.exe",
      configPath: "C:/Users/dev/AppData/Roaming/Ducks/ducks.toml",
      isBundled: true,
    });

    renderDuckSettings({ settings: devSettings });

    expect(screen.queryByTestId("engine-variant-juce")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("engine-variant-native")
    ).not.toBeInTheDocument();
  });
});
