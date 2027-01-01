import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { EngineVariant } from "../types/ducksApi";
import type { GlobalVoiceHotkeys, KeyBinding } from "../types/models";

const DEFAULT_GLOBAL_HOTKEYS: GlobalVoiceHotkeys = {
  muteMic: null,
  toggleBypass: null,
  cyclePreset: null,
};

export interface SettingsState {
  ducks: {
    exe: string;
    configPath: string;
    engineVariant?: EngineVariant;
    autoStartEngine?: boolean;
    onboardingCompleted?: boolean;
    launchAtStartup?: boolean;
    startMinimized?: boolean;
    developerMode?: boolean;
    globalHotkeys?: GlobalVoiceHotkeys;
    logs: string[];
    endpoints: {
      audio: string;
      auth: string;
      graph: string;
    };
  };
  auth: {
    refreshBeforeTokenExpire: number;
  };
}

export const LEGACY_LOCAL_API_ENDPOINT = "http://127.0.0.1:8081";

export function getDefaultAudioEndpoint(): string {
  return String(import.meta.env.VITE_DUCKS_URL ?? "").trim() || "127.0.0.1:50051";
}

export function getDefaultAuthEndpoint(): string {
  return (
    String(import.meta.env.VITE_AUTH_URL ?? "").trim() ||
    LEGACY_LOCAL_API_ENDPOINT
  );
}

export function getDefaultGraphEndpoint(): string {
  return (
    String(import.meta.env.VITE_GRAPH_URL ?? "").trim() ||
    LEGACY_LOCAL_API_ENDPOINT
  );
}

export function resolveAuthEndpoint(override?: string | null): string {
  return String(override ?? "").trim() || getDefaultAuthEndpoint();
}

export function resolveGraphEndpoint(override?: string | null): string {
  return String(override ?? "").trim() || getDefaultGraphEndpoint();
}

const initialState: SettingsState = {
  ducks: {
    exe: "",
    configPath: "",
    engineVariant: undefined,
    autoStartEngine: true,
    onboardingCompleted: false,
    launchAtStartup: false,
    startMinimized: false,
    developerMode: false,
    globalHotkeys: { ...DEFAULT_GLOBAL_HOTKEYS },
    logs: [],
    endpoints: {
      audio: getDefaultAudioEndpoint(),
      auth: "",
      graph: "",
    },
  },
  auth: {
    refreshBeforeTokenExpire: 60_000,
  },
};

const settingsSlice = createSlice({
  name: "settings",
  initialState,
  reducers: {
    setExePath: (state, action: PayloadAction<string>) => {
      state.ducks.exe = action.payload;
    },
    setConfigPath: (state, action: PayloadAction<string>) => {
      state.ducks.configPath = action.payload;
    },
    setEngineVariant: (state, action: PayloadAction<EngineVariant>) => {
      state.ducks.engineVariant = action.payload;
    },
    setAutoStartEngine: (state, action: PayloadAction<boolean>) => {
      state.ducks.autoStartEngine = action.payload;
    },
    setOnboardingCompleted: (state, action: PayloadAction<boolean>) => {
      state.ducks.onboardingCompleted = action.payload;
    },
    setLaunchAtStartup: (state, action: PayloadAction<boolean>) => {
      state.ducks.launchAtStartup = action.payload;
    },
    setStartMinimized: (state, action: PayloadAction<boolean>) => {
      state.ducks.startMinimized = action.payload;
    },
    setDeveloperMode: (state, action: PayloadAction<boolean>) => {
      state.ducks.developerMode = action.payload;
    },
    setGlobalHotkey: (
      state,
      action: PayloadAction<{
        action: keyof GlobalVoiceHotkeys;
        binding: KeyBinding | null;
      }>
    ) => {
      if (!state.ducks.globalHotkeys) {
        state.ducks.globalHotkeys = { ...DEFAULT_GLOBAL_HOTKEYS };
      }
      state.ducks.globalHotkeys[action.payload.action] = action.payload.binding;
    },
    clearGlobalHotkey: (
      state,
      action: PayloadAction<keyof GlobalVoiceHotkeys>
    ) => {
      if (!state.ducks.globalHotkeys) {
        state.ducks.globalHotkeys = { ...DEFAULT_GLOBAL_HOTKEYS };
      }
      state.ducks.globalHotkeys[action.payload] = null;
    },
    setAudioEndpoint: (state, action: PayloadAction<string>) => {
      state.ducks.endpoints.audio = action.payload;
    },
    setAuthEndpoint: (state, action: PayloadAction<string>) => {
      state.ducks.endpoints.auth = action.payload;
    },
    setGraphEndpoint: (state, action: PayloadAction<string>) => {
      state.ducks.endpoints.graph = action.payload;
    },
    resetBackendEndpoints: (state) => {
      state.ducks.endpoints.auth = "";
      state.ducks.endpoints.graph = "";
    },
    clearDucksLogs: (state) => {
      state.ducks.logs = [];
    },
    addDucksLog: (state, action: PayloadAction<string>) => {
      state.ducks.logs.push(action.payload);
      if (state.ducks.logs.length > 500) {
        state.ducks.logs.shift();
      }
    },
    setRefreshBeforeTokenExpire: (state, action: PayloadAction<number>) => {
      state.auth.refreshBeforeTokenExpire = action.payload;
    },
  },
});

export const {
  setExePath,
  setConfigPath,
  setEngineVariant,
  setAutoStartEngine,
  setOnboardingCompleted,
  setLaunchAtStartup,
  setStartMinimized,
  setDeveloperMode,
  setGlobalHotkey,
  clearGlobalHotkey,
  setAudioEndpoint,
  setAuthEndpoint,
  setGraphEndpoint,
  resetBackendEndpoints,
  clearDucksLogs,
  addDucksLog,
  setRefreshBeforeTokenExpire,
} = settingsSlice.actions;

export default settingsSlice.reducer;
