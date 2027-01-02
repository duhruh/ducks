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
    exe: "C:/dev/audio/server/main.exe",
    configPath: "C:/dev/audio/ducks.toml",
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

  it("restores bundled engine defaults and restarts when running", () => {
    stubEngineDefaults({
      exe: "C:/Program Files/Ducks/resources/bin/ducks-engine.exe",
      configPath: "C:/Users/dev/AppData/Roaming/Ducks/ducks.toml",
      isBundled: true,
    });

    const props = renderDeveloperSettings({
      ducks: { ...baseDucks, isStarted: true, isRunning: true },
    });

    fireEvent.click(screen.getByRole("button", { name: "Use Bundled Default" }));

    expect(props.onSetExe).toHaveBeenCalledWith(
      "C:/Program Files/Ducks/resources/bin/ducks-engine.exe"
    );
    expect(props.onSetConfigPath).toHaveBeenCalledWith(
      "C:/Users/dev/AppData/Roaming/Ducks/ducks.toml"
    );
    expect(props.updateProcessConfig).toHaveBeenCalledWith(
      "C:/Program Files/Ducks/resources/bin/ducks-engine.exe",
      "C:/Users/dev/AppData/Roaming/Ducks/ducks.toml"
    );
    expect(props.onRestart).toHaveBeenCalledTimes(1);
  });

  it("saves engine paths and re-initializes client when running", () => {
    stubEngineDefaults({
      exe: "C:/Program Files/Ducks/resources/bin/ducks-engine.exe",
      configPath: "C:/Users/dev/AppData/Roaming/Ducks/ducks.toml",
      isBundled: true,
    });

    const props = renderDeveloperSettings({
      ducks: { ...baseDucks, isStarted: true, isRunning: true },
    });

    fireEvent.click(screen.getByTestId("save-ducks-config-button"));

    expect(props.updateProcessConfig).toHaveBeenCalledWith(
      "C:/dev/audio/server/main.exe",
      "C:/dev/audio/ducks.toml"
    );
    expect(props.initializeClient).toHaveBeenCalledWith("127.0.0.1:50051");
    expect(props.onRestart).not.toHaveBeenCalled();
  });

  it("updates executable path without restarting when engine is stopped", () => {
    stubEngineDefaults({
      exe: "C:/Program Files/Ducks/resources/bin/ducks-engine.exe",
      configPath: "C:/Users/dev/AppData/Roaming/Ducks/ducks.toml",
      isBundled: true,
    });

    const props = renderDeveloperSettings();

    fireEvent.change(screen.getByLabelText("Executable Path"), {
      target: { value: "C:/custom/ducks-engine.exe" },
    });

    expect(props.onSetExe).toHaveBeenCalledWith("C:/custom/ducks-engine.exe");
    expect(props.onRestart).not.toHaveBeenCalled();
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
