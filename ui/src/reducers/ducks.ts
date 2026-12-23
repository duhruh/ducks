import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { AudioDevice } from "../types/models";
import type { ThunkExtra } from "../store/types";

export const setMasterGain = createAsyncThunk<unknown, number, { extra: ThunkExtra }>(
  "ducks/setMasterGain",
  async (gain, thunkAPI) => {
    return thunkAPI.extra.services.audio.SetMasterGain(gain);
  }
);

export interface DucksState {
  debug: boolean;
  isStarted: boolean;
  isRunning: boolean;
  audioDevices: AudioDevice[];
  currentAudioDevice: AudioDevice;
}

const initialState: DucksState = {
  debug: false,
  isStarted: false,
  isRunning: false,
  audioDevices: [],
  currentAudioDevice: {
    type: "",
    name: "",
    bufferSize: 0,
    sampleRate: 0,
  },
};

const ducksSlice = createSlice({
  name: "ducks",
  initialState,
  reducers: {
    toggleDucksIsStarted: (state, action: PayloadAction<boolean>) => {
      state.isStarted = action.payload;
    },
    toggleDucksIsRunning: (state, action: PayloadAction<boolean>) => {
      state.isRunning = action.payload;
    },
    setAudioDevice: (state, action: PayloadAction<AudioDevice>) => {
      state.currentAudioDevice = action.payload;
    },
    setAudioDevices: (state, action: PayloadAction<AudioDevice[]>) => {
      state.audioDevices = action.payload;
    },
  },
});

export const {
  toggleDucksIsStarted,
  toggleDucksIsRunning,
  setAudioDevice,
  setAudioDevices,
} = ducksSlice.actions;

export default ducksSlice.reducer;
