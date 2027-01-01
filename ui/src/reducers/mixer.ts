import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type {
  AudioAppInfo,
  MidiBinding,
  MixerBusConfig,
  MixerState,
  MixerStripConfig,
} from "../types/models";

export type MixerLayoutMode = "side-by-side" | "stacked";
export type MixerBayViewMode = "full" | "strips" | "compact";

export interface MixerSliceState extends MixerState {
  runningApps: AudioAppInfo[];
  layoutMode: MixerLayoutMode;
  collapsedStrips: Record<string, boolean>;
  collapsedBuses: Record<string, boolean>;
  showInputFaders: boolean;
  showOutputFaders: boolean;
  midiEnabled: boolean;
  midiBindings: Record<string, MidiBinding>;
  spectrumTapSource?: string;
}

export const DEFAULT_MIXER_STRIPS: MixerStripConfig[] = [
  {
    id: "strip-mic",
    name: "Mic 1",
    sourceKind: "MIXER_SOURCE_DEVICE",
    deviceType: "Windows Audio",
    deviceName: "",
    appPid: 0,
    appName: "",
    gainDb: 0,
    muted: false,
    solo: false,
    mono: false,
    routes: ["A1", "B1", "B2"],
    graphId: "",
    fxBypass: false,
  },
  {
    id: "strip-chat",
    name: "Chat / Discord",
    sourceKind: "MIXER_SOURCE_APP",
    deviceType: "Windows Audio",
    deviceName: "",
    appPid: 0,
    appName: "",
    gainDb: 0,
    muted: false,
    solo: false,
    mono: false,
    routes: ["A1", "B2"],
    graphId: "",
    fxBypass: false,
  },
  {
    id: "strip-game",
    name: "Game / Media",
    sourceKind: "MIXER_SOURCE_APP",
    deviceType: "Windows Audio",
    deviceName: "",
    appPid: 0,
    appName: "",
    gainDb: 0,
    muted: false,
    solo: false,
    mono: false,
    routes: ["A1", "B2"],
    graphId: "",
    fxBypass: false,
  },
  {
    id: "strip-aux",
    name: "Aux / Line In",
    sourceKind: "MIXER_SOURCE_DEVICE",
    deviceType: "Windows Audio",
    deviceName: "",
    appPid: 0,
    appName: "",
    gainDb: 0,
    muted: false,
    solo: false,
    mono: false,
    routes: ["A1"],
    graphId: "",
    fxBypass: false,
  },
];

export const DEFAULT_MIXER_BUSES: MixerBusConfig[] = [
  {
    id: "A1",
    name: "Headphones",
    deviceType: "Windows Audio",
    deviceName: "",
    gainDb: 0,
    muted: false,
  },
  {
    id: "A2",
    name: "Speakers",
    deviceType: "Windows Audio",
    deviceName: "",
    gainDb: 0,
    muted: false,
  },
  {
    id: "B1",
    name: "Mic / Chat Out",
    deviceType: "Windows Audio",
    deviceName: "",
    gainDb: 0,
    muted: false,
  },
  {
    id: "B2",
    name: "Stream Mix",
    deviceType: "Windows Audio",
    deviceName: "",
    gainDb: 0,
    muted: false,
  },
];

const initialState: MixerSliceState = {
  enabled: false,
  strips: DEFAULT_MIXER_STRIPS,
  buses: DEFAULT_MIXER_BUSES,
  runningApps: [],
  layoutMode: "side-by-side",
  collapsedStrips: {},
  collapsedBuses: {},
  showInputFaders: true,
  showOutputFaders: true,
  midiEnabled: true,
  midiBindings: {},
  spectrumTapSource: "",
};

const mixerSlice = createSlice({
  name: "mixer",
  initialState,
  reducers: {
    setMixerEnabled: (state, action: PayloadAction<boolean>) => {
      state.enabled = action.payload;
    },
    addMixerStrip: (
      state,
      action: PayloadAction<Partial<MixerStripConfig> | undefined>
    ) => {
      if (state.strips.length >= 8) return;
      const num = state.strips.length + 1;
      const id = action.payload?.id ?? `strip-${Date.now()}-${num}`;
      state.strips.push({
        id,
        name: action.payload?.name ?? `Input ${num}`,
        sourceKind: action.payload?.sourceKind ?? "MIXER_SOURCE_DEVICE",
        deviceType: action.payload?.deviceType ?? "Windows Audio",
        deviceName: action.payload?.deviceName ?? "",
        appPid: action.payload?.appPid ?? 0,
        appName: action.payload?.appName ?? "",
        gainDb: action.payload?.gainDb ?? 0,
        muted: action.payload?.muted ?? false,
        solo: action.payload?.solo ?? false,
        mono: action.payload?.mono ?? false,
        routes: action.payload?.routes ?? ["A1"],
        graphId: action.payload?.graphId ?? "",
        fxBypass: action.payload?.fxBypass ?? false,
      });
    },
    removeMixerStrip: (state, action: PayloadAction<string>) => {
      if (state.strips.length <= 1) return;
      state.strips = state.strips.filter((s) => s.id !== action.payload);
      if (state.collapsedStrips) {
        delete state.collapsedStrips[action.payload];
      }
      if (state.midiBindings) {
        delete state.midiBindings[`strip:${action.payload}`];
      }
    },
    updateMixerStrip: (
      state,
      action: PayloadAction<{ id: string; patch: Partial<MixerStripConfig> }>
    ) => {
      const strip = state.strips.find((s) => s.id === action.payload.id);
      if (!strip) return;
      Object.assign(strip, action.payload.patch);
    },
    toggleStripRoute: (
      state,
      action: PayloadAction<{ stripId: string; busId: string }>
    ) => {
      const strip = state.strips.find((s) => s.id === action.payload.stripId);
      if (!strip) return;
      const idx = strip.routes.indexOf(action.payload.busId);
      if (idx >= 0) {
        strip.routes.splice(idx, 1);
      } else {
        strip.routes.push(action.payload.busId);
      }
    },
    updateMixerBus: (
      state,
      action: PayloadAction<{ id: string; patch: Partial<MixerBusConfig> }>
    ) => {
      const bus = state.buses.find((b) => b.id === action.payload.id);
      if (!bus) return;
      Object.assign(bus, action.payload.patch);
    },
    setRunningApps: (state, action: PayloadAction<AudioAppInfo[]>) => {
      state.runningApps = action.payload;
    },
    setMixerLayoutMode: (state, action: PayloadAction<MixerLayoutMode>) => {
      state.layoutMode = action.payload;
    },
    setInputBayViewMode: (state, action: PayloadAction<MixerBayViewMode>) => {
      if (action.payload === "full") {
        state.showInputFaders = true;
        state.collapsedStrips = {};
      } else if (action.payload === "strips") {
        state.showInputFaders = true;
        const next: Record<string, boolean> = {};
        for (const strip of state.strips) {
          next[strip.id] = true;
        }
        state.collapsedStrips = next;
      } else {
        state.showInputFaders = false;
        state.collapsedStrips = {};
      }
    },
    setOutputBayViewMode: (state, action: PayloadAction<MixerBayViewMode>) => {
      if (action.payload === "full") {
        state.showOutputFaders = true;
        state.collapsedBuses = {};
      } else if (action.payload === "strips") {
        state.showOutputFaders = true;
        const next: Record<string, boolean> = {};
        for (const bus of state.buses) {
          next[bus.id] = true;
        }
        state.collapsedBuses = next;
      } else {
        state.showOutputFaders = false;
        state.collapsedBuses = {};
      }
    },
    toggleStripCollapsed: (state, action: PayloadAction<string>) => {
      if (state.showInputFaders === false) return;
      if (!state.collapsedStrips) {
        state.collapsedStrips = {};
      }
      state.collapsedStrips[action.payload] =
        !state.collapsedStrips[action.payload];
    },
    setAllStripsCollapsed: (state, action: PayloadAction<boolean>) => {
      if (action.payload) {
        state.showInputFaders = true;
      }
      const next: Record<string, boolean> = {};
      for (const strip of state.strips) {
        next[strip.id] = action.payload;
      }
      state.collapsedStrips = next;
    },
    toggleBusCollapsed: (state, action: PayloadAction<string>) => {
      if (state.showOutputFaders === false) return;
      if (!state.collapsedBuses) {
        state.collapsedBuses = {};
      }
      state.collapsedBuses[action.payload] =
        !state.collapsedBuses[action.payload];
    },
    setAllBusesCollapsed: (state, action: PayloadAction<boolean>) => {
      if (action.payload) {
        state.showOutputFaders = true;
      }
      const next: Record<string, boolean> = {};
      for (const bus of state.buses) {
        next[bus.id] = action.payload;
      }
      state.collapsedBuses = next;
    },
    setShowInputFaders: (state, action: PayloadAction<boolean>) => {
      state.showInputFaders = action.payload;
      if (!action.payload) {
        state.collapsedStrips = {};
      }
    },
    setShowOutputFaders: (state, action: PayloadAction<boolean>) => {
      state.showOutputFaders = action.payload;
      if (!action.payload) {
        state.collapsedBuses = {};
      }
    },
    setMidiBinding: (
      state,
      action: PayloadAction<{ targetKey: string; binding: MidiBinding }>
    ) => {
      if (!state.midiBindings) {
        state.midiBindings = {};
      }
      state.midiBindings[action.payload.targetKey] = action.payload.binding;
    },
    clearMidiBinding: (state, action: PayloadAction<string>) => {
      if (state.midiBindings) {
        delete state.midiBindings[action.payload];
      }
    },
    clearAllMidiBindings: (state) => {
      state.midiBindings = {};
    },
    setMidiEnabled: (state, action: PayloadAction<boolean>) => {
      state.midiEnabled = action.payload;
    },
    setSpectrumTapSource: (state, action: PayloadAction<string>) => {
      state.spectrumTapSource = action.payload;
    },
    moveMidiBinding: (
      state,
      action: PayloadAction<{ fromKey: string; toKey: string }>
    ) => {
      const { fromKey, toKey } = action.payload;
      if (fromKey === toKey || !state.midiBindings?.[fromKey]) {
        return;
      }
      state.midiBindings[toKey] = state.midiBindings[fromKey];
      delete state.midiBindings[fromKey];
    },
    toggleMidiBindingEnabled: (state, action: PayloadAction<string>) => {
      const binding = state.midiBindings?.[action.payload];
      if (!binding) return;
      binding.enabled = binding.enabled === false;
    },
    hydrateMixerState: (state, action: PayloadAction<Partial<MixerState>>) => {
      if (typeof action.payload.enabled === "boolean") {
        state.enabled = action.payload.enabled;
      }
      if (action.payload.strips && action.payload.strips.length > 0) {
        state.strips = action.payload.strips;
      }
      if (action.payload.buses && action.payload.buses.length > 0) {
        state.buses = action.payload.buses;
      }
    },
  },
});

export const {
  setMixerEnabled,
  addMixerStrip,
  removeMixerStrip,
  updateMixerStrip,
  toggleStripRoute,
  updateMixerBus,
  setRunningApps,
  setMixerLayoutMode,
  setInputBayViewMode,
  setOutputBayViewMode,
  toggleStripCollapsed,
  setAllStripsCollapsed,
  toggleBusCollapsed,
  setAllBusesCollapsed,
  setShowInputFaders,
  setShowOutputFaders,
  setMidiBinding,
  clearMidiBinding,
  clearAllMidiBindings,
  setMidiEnabled,
  setSpectrumTapSource,
  moveMidiBinding,
  toggleMidiBindingEnabled,
  hydrateMixerState,
} = mixerSlice.actions;

export default mixerSlice.reducer;
