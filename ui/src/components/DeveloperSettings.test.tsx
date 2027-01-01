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
import DeveloperSettings, {
  type DeveloperSettingsProps,
} from "./DeveloperSettings";

const devSettings: SettingsState = {
  ducks: {
    exe: "C:/dev/audio/ducks/main.exe",
    configPath: "C:/dev/audio/ducks.toml",
    engineVariant: "juce",
    autoStartEngine: true,
    onboardingCompleted: true,
    launchAtStartup: false,
    startMinimized: false,
    developerMode: true,
    logs: [],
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
    updater: {
      previewSplash: vi.fn(async () => ({ ok: true })),
      check: vi.fn(async () => ({
        phase: "idle" as const,
        currentVersion: "0.10.0",
        message: "Ready",
      })),
      getStatus: vi.fn(async () => ({
        phase: "idle" as const,
        currentVersion: "0.10.0",
        message: "Ready",
      })),
      download: vi.fn(async () => ({ ok: true })),
      apply: vi.fn(async () => ({ ok: true })),
      onStatus: vi.fn(() => () => {}),
    } as never,
  };
}

function renderDeveloperSettings(
  overrides: Partial<DeveloperSettingsProps> = {}
) {
  const props: DeveloperSettingsProps = {
    settings: devSettings,
    ducks: baseDucks,
    cloudAccountsEnabled: true,
    onTurnOffDeveloperMode: vi.fn(),
    onRestart: vi.fn(),
    updateProcessConfig: vi.fn(),
    initializeClient: vi.fn(),
    onSetExe: vi.fn(),
    onSetConfigPath: vi.fn(),
    onSelectEngineVariant: vi.fn(),
    onSetAudioEndpoint: vi.fn(),
    onSetAuthEndpoint: vi.fn(),
    onSetGraphEndpoint: vi.fn(),
    onResetBackendEndpoints: vi.fn(),
    ...overrides,
  };

  const store = configureStore({
    reducer: rootReducer,
    middleware: (g) => g({ serializableCheck: false }),
  });

  render(
    <Provider store={store}>
      <ThemeProvider theme={configureTheme()}>
        <DeveloperSettings {...props} />
      </ThemeProvider>
    </Provider>
  );

  return props;
}

describe("DeveloperSettings", () => {
  afterEach(() => {
    delete window.ducksApi;
    vi.unstubAllEnvs();
  });

  it("switches to native engine, updates executable path, and restarts when running", () => {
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

    const props = renderDeveloperSettings({
      ducks: { ...baseDucks, isStarted: true, isRunning: true },
    });

    expect(screen.getByTestId("engine-variant-switcher")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("engine-variant-native"));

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

    const props = renderDeveloperSettings();

    fireEvent.click(screen.getByTestId("engine-variant-native"));

    expect(props.onSelectEngineVariant).toHaveBeenCalledWith("native");
    expect(props.onSetExe).toHaveBeenCalledWith("C:/dev/audio/native/main.exe");
    expect(props.updateProcessConfig).toHaveBeenCalledWith(
      "C:/dev/audio/native/main.exe",
      "C:/dev/audio/ducks.toml"
    );
    expect(props.onRestart).not.toHaveBeenCalled();
  });

  it("shows the engine backend switcher in packaged production builds when both engines are bundled", () => {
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

    const props = renderDeveloperSettings({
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

    renderDeveloperSettings();

    expect(screen.queryByTestId("engine-variant-juce")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("engine-variant-native")
    ).not.toBeInTheDocument();
  });

  it("shows build default placeholders and resets custom backend endpoint overrides", () => {
    vi.stubEnv("VITE_AUTH_URL", "https://api.ducks.duhruh.dev");
    vi.stubEnv("VITE_GRAPH_URL", "https://api.ducks.duhruh.dev");

    const props = renderDeveloperSettings({
      settings: {
        ...devSettings,
        ducks: {
          ...devSettings.ducks,
          endpoints: {
            audio: "127.0.0.1:50051",
            auth: "https://custom.example.com",
            graph: "",
          },
        },
      },
    });

    expect(screen.getByTestId("backend-network-card")).toBeInTheDocument();
    expect(screen.getByLabelText("Auth Service URL")).toHaveAttribute(
      "placeholder",
      "https://api.ducks.duhruh.dev"
    );
    expect(screen.getByLabelText("Graph Service URL")).toHaveAttribute(
      "placeholder",
      "https://api.ducks.duhruh.dev"
    );
    expect(
      screen.getByTestId("effective-backend-endpoints")
    ).toHaveTextContent("Effective Auth: https://custom.example.com");
    expect(
      screen.getByTestId("effective-backend-endpoints")
    ).toHaveTextContent("Effective Graph: https://api.ducks.duhruh.dev");

    fireEvent.click(screen.getByTestId("reset-backend-endpoints-button"));
    expect(props.onResetBackendEndpoints).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("developer-mode-turn-off"));
    expect(props.onTurnOffDeveloperMode).toHaveBeenCalledTimes(1);
  });

  it("hides Backend & Network card when cloud accounts are disabled and invokes previewSplash", () => {
    stubEngineDefaults({
      exe: "C:/Program Files/Ducks/resources/bin/ducks-engine.exe",
      configPath: "C:/Users/dev/AppData/Roaming/Ducks/ducks.toml",
      isBundled: true,
    });

    renderDeveloperSettings({ cloudAccountsEnabled: false });

    expect(
      screen.queryByTestId("backend-network-card")
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("preview-splash-button"));
    expect(window.ducksApi?.updater?.previewSplash).toHaveBeenCalledTimes(1);
  });
});
