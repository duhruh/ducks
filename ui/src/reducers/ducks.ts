import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";

export const setMasterGain = createAsyncThunk(
  "ducks/setMasterGainStatus",
  async (gain, thunkAPI) => {
    return await thunkAPI.extra.services.audio.SetMasterGain(gain);
  }
);

interface AudioDevice {
  type: string;
  name: string;
  bufferSize: number;
  sampleRate: number;
}

interface DucksState {
  debug: boolean;
  isStarted: boolean;
  isRunning: boolean;
  audioDevices: any;
  currentAudioDevice: AudioDevice;
}

const defaultState: DucksState = {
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
  initialState: defaultState,
  reducers: {
    toggleDucksIsStarted: (state, action) => {
      state.isStarted = action.payload.started;
    },
    toggleDucksIsRunning: (state, action) => {
      state.isRunning = action.payload.running;
    },
    setAudioDevice: (state, action) => {
      state.currentAudioDevice = action.payload.device;
    },
    setAudioDevices: (state, action) => {
      state.audioDevices = action.payload.devices;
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
