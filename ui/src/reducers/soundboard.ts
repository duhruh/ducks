import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { generateSoundKey } from "../components/soundboard/utils";
import {
  createDefaultSoundboardSounds,
  DEFAULT_SOUNDBOARD_SOUNDS,
} from "../data/defaultSounds";
import { DEMO_SOUNDS } from "../data/demoData";
import type { ThunkExtra } from "../store/types";
import type { KeyBinding, PlaybackDeviceInfo, SoundItem } from "../types/models";
import { continueOffline, enterDemoMode, logoutUser } from "./auth";

export interface SoundboardState {
  sounds: SoundItem[];
  defaultsSeeded?: boolean;
  keyMap: Record<string, KeyBinding>;
  playbackDevice: string;
  devices: PlaybackDeviceInfo[];
}

const initialState: SoundboardState = {
  sounds: createDefaultSoundboardSounds(),
  defaultsSeeded: true,
  keyMap: {},
  playbackDevice: "",
  devices: [],
};

function appendMissingDefaultSounds(state: SoundboardState): void {
  const existingUuids = new Set(state.sounds.map((s) => s.uuid));
  const existingPaths = new Set(state.sounds.map((s) => s.path));
  for (const def of DEFAULT_SOUNDBOARD_SOUNDS) {
    if (!existingUuids.has(def.uuid) && !existingPaths.has(def.path)) {
      state.sounds.push({ ...def });
    }
  }
}

function clearDemoSoundboardState(state: SoundboardState): void {
  const demoUuids = new Set(
    state.sounds.filter((s) => s.path.startsWith("demo://")).map((s) => s.uuid)
  );
  state.sounds = state.sounds.filter((s) => !s.path.startsWith("demo://"));
  for (const uuid of demoUuids) {
    delete state.keyMap[generateSoundKey(uuid)];
  }
  state.devices = state.devices.filter((d) => d.deviceId !== "demo-vb-cable");
  if (state.playbackDevice === "demo-vb-cable") {
    state.playbackDevice = state.devices[0]?.deviceId ?? "";
  }
}

export const registerSoundKeybinding = createAsyncThunk<
  KeyBinding,
  KeyBinding,
  { extra: ThunkExtra }
>("soundboard/registerKeybinding", async (binding, thunkAPI) => {
  thunkAPI.extra.services.keybinding.registerKeybinding(binding);
  return binding;
});

export const unregisterSoundKeybinding = createAsyncThunk<
  string,
  KeyBinding,
  { extra: ThunkExtra }
>("soundboard/unregisterKeybinding", async (binding, thunkAPI) => {
  thunkAPI.extra.services.keybinding.unregisterKeybinding(binding);
  return binding.name;
});

const soundboardSlice = createSlice({
  name: "soundboard",
  initialState,
  reducers: {
    addSoundboardSound: (state, action: PayloadAction<SoundItem>) => {
      state.sounds.push(action.payload);
    },
    deleteSoundboardSound: (state, action: PayloadAction<string>) => {
      state.sounds = state.sounds.filter((s) => s.uuid !== action.payload);
    },
    setKeyMap: (state, action: PayloadAction<KeyBinding>) => {
      state.keyMap[action.payload.name] = action.payload;
    },
    deleteKeyMap: (state, action: PayloadAction<string>) => {
      delete state.keyMap[action.payload];
    },
    setPlaybackDevice: (state, action: PayloadAction<string>) => {
      state.playbackDevice = action.payload;
    },
    setPlaybackDevices: (state, action: PayloadAction<PlaybackDeviceInfo[]>) => {
      state.devices = action.payload;
      if (state.playbackDevice === "" && action.payload.length > 0) {
        state.playbackDevice = "default";
      }
    },
    setSoundVolume: (
      state,
      action: PayloadAction<{ uuid: string; volume: number }>
    ) => {
      const target = state.sounds.find((s) => s.uuid === action.payload.uuid);
      if (target) {
        target.volume = action.payload.volume;
      }
    },
    seedDefaultSoundsIfNeeded: (state) => {
      if (!state.defaultsSeeded) {
        appendMissingDefaultSounds(state);
        state.defaultsSeeded = true;
      }
    },
    restoreDefaultSounds: (state) => {
      appendMissingDefaultSounds(state);
      state.defaultsSeeded = true;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(registerSoundKeybinding.fulfilled, (state, action) => {
        state.keyMap[action.payload.name] = action.payload;
      })
      .addCase(unregisterSoundKeybinding.fulfilled, (state, action) => {
        delete state.keyMap[action.payload];
      })
      .addCase(enterDemoMode, (state) => {
        state.sounds = DEMO_SOUNDS.map((s) => ({ ...s }));
        if (state.devices.length === 0) {
          state.devices = [
            { deviceId: "default", label: "System Default Output" },
            { deviceId: "demo-vb-cable", label: "CABLE Input (VB-Audio Virtual Cable)" },
          ];
          state.playbackDevice = "default";
        }
      })
      .addCase(continueOffline, (state) => {
        clearDemoSoundboardState(state);
      })
      .addCase(logoutUser, (state) => {
        clearDemoSoundboardState(state);
      });
  },
});

export const {
  addSoundboardSound,
  deleteSoundboardSound,
  setKeyMap,
  deleteKeyMap,
  setPlaybackDevice,
  setPlaybackDevices,
  setSoundVolume,
  seedDefaultSoundsIfNeeded,
  restoreDefaultSounds,
} = soundboardSlice.actions;

export default soundboardSlice.reducer;
