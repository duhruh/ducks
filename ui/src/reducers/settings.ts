import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export interface SettingsState {
  ducks: {
    exe: string;
    configPath: string;
    autoStartEngine?: boolean;
    onboardingCompleted?: boolean;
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

const initialState: SettingsState = {
  ducks: {
    exe: "",
    configPath: "",
    autoStartEngine: true,
    onboardingCompleted: false,
    logs: [],
    endpoints: {
      audio: import.meta.env.VITE_DUCKS_URL ?? "127.0.0.1:50051",
      auth: import.meta.env.VITE_AUTH_URL ?? "http://127.0.0.1:8081",
      graph: import.meta.env.VITE_GRAPH_URL ?? "http://127.0.0.1:8081",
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
    setAutoStartEngine: (state, action: PayloadAction<boolean>) => {
      state.ducks.autoStartEngine = action.payload;
    },
    setOnboardingCompleted: (state, action: PayloadAction<boolean>) => {
      state.ducks.onboardingCompleted = action.payload;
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
  setAutoStartEngine,
  setOnboardingCompleted,
  setAudioEndpoint,
  setAuthEndpoint,
  setGraphEndpoint,
  clearDucksLogs,
  addDucksLog,
  setRefreshBeforeTokenExpire,
} = settingsSlice.actions;

export default settingsSlice.reducer;
