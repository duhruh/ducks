import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import {
  getMidiTargetKey,
  isContinuousMidiTarget,
} from "../services/MidiService";
import type {
  GlobalVoiceHotkeys,
  HotkeyMapping,
  MidiBinding,
  MidiMapping,
  MidiTarget,
} from "../types/models";

export interface MidiSliceState {
  enabled: boolean;
  advancedMode: boolean;
  mappings: Record<string, MidiMapping>;
  hotkeys?: Record<string, HotkeyMapping>;
}

const initialState: MidiSliceState = {
  enabled: true,
  advancedMode: false,
  mappings: {},
  hotkeys: {},
};

const midiSlice = createSlice({
  name: "midi",
  initialState,
  reducers: {
    setMidiEnabled: (state, action: PayloadAction<boolean>) => {
      state.enabled = action.payload;
    },
    setMidiAdvancedMode: (state, action: PayloadAction<boolean>) => {
      state.advancedMode = action.payload;
    },
    upsertMidiMapping: (state, action: PayloadAction<MidiMapping>) => {
      if (!state.mappings) {
        state.mappings = {};
      }
      const key = action.payload.id || getMidiTargetKey(action.payload.target);
      state.mappings[key] = { ...action.payload, id: key };
    },
    updateMidiMapping: (
      state,
      action: PayloadAction<{ key: string; patch: Partial<MidiMapping> }>
    ) => {
      const mapping = state.mappings?.[action.payload.key];
      if (!mapping) return;
      Object.assign(mapping, action.payload.patch);
    },
    toggleMidiMappingEnabled: (state, action: PayloadAction<string>) => {
      const mapping = state.mappings?.[action.payload];
      if (!mapping) return;
      mapping.enabled = mapping.enabled === false;
    },
    reassignMidiMapping: (
      state,
      action: PayloadAction<{ fromKey: string; toTarget: MidiTarget }>
    ) => {
      if (!state.mappings) return;
      const existing = state.mappings[action.payload.fromKey];
      if (!existing) return;
      const toKey = getMidiTargetKey(action.payload.toTarget);
      if (toKey === action.payload.fromKey) {
        existing.target = action.payload.toTarget;
        return;
      }
      const isGain =
        action.payload.toTarget.kind === "mixer.strip.gain" ||
        action.payload.toTarget.kind === "mixer.bus.gain";
      const wasGain =
        existing.target.kind === "mixer.strip.gain" ||
        existing.target.kind === "mixer.bus.gain";
      let minValue = existing.minValue;
      let maxValue = existing.maxValue;
      if (isGain && !wasGain) {
        minValue = -60;
        maxValue = 12;
      } else if (!isGain && wasGain) {
        minValue = 0;
        maxValue = 1;
      }
      state.mappings[toKey] = {
        ...existing,
        id: toKey,
        target: action.payload.toTarget,
        minValue,
        maxValue,
        triggerMode: isContinuousMidiTarget(action.payload.toTarget.kind)
          ? undefined
          : existing.triggerMode ?? "toggle",
      };
      delete state.mappings[action.payload.fromKey];
    },
    removeMidiMapping: (state, action: PayloadAction<string>) => {
      if (state.mappings) {
        delete state.mappings[action.payload];
      }
    },
    removeMidiMappingsForStrip: (state, action: PayloadAction<string>) => {
      if (state.mappings) {
        for (const [key, mapping] of Object.entries(state.mappings)) {
          if (mapping.target.stripId === action.payload) {
            delete state.mappings[key];
          }
        }
      }
      if (state.hotkeys) {
        for (const [key, mapping] of Object.entries(state.hotkeys)) {
          if (mapping.target.stripId === action.payload) {
            delete state.hotkeys[key];
          }
        }
      }
    },
    upsertHotkeyMapping: (state, action: PayloadAction<HotkeyMapping>) => {
      if (!state.hotkeys) {
        state.hotkeys = {};
      }
      const key = action.payload.id || getMidiTargetKey(action.payload.target);
      state.hotkeys[key] = { ...action.payload, id: key };
    },
    updateHotkeyMapping: (
      state,
      action: PayloadAction<{ key: string; patch: Partial<HotkeyMapping> }>
    ) => {
      const mapping = state.hotkeys?.[action.payload.key];
      if (!mapping) return;
      Object.assign(mapping, action.payload.patch);
    },
    toggleHotkeyMappingEnabled: (state, action: PayloadAction<string>) => {
      const mapping = state.hotkeys?.[action.payload];
      if (!mapping) return;
      mapping.enabled = mapping.enabled === false;
    },
    removeHotkeyMapping: (state, action: PayloadAction<string>) => {
      if (state.hotkeys) {
        delete state.hotkeys[action.payload];
      }
    },
    migrateLegacyVoiceHotkeys: (
      state,
      action: PayloadAction<GlobalVoiceHotkeys>
    ) => {
      if (!state.hotkeys) {
        state.hotkeys = {};
      }
      const entries: Array<{
        binding: GlobalVoiceHotkeys[keyof GlobalVoiceHotkeys];
        target: MidiTarget;
      }> = [
        {
          binding: action.payload.muteMic,
          target: { kind: "voice.mute", label: "Home · Mute Voice" },
        },
        {
          binding: action.payload.toggleBypass,
          target: { kind: "voice.bypass", label: "Home · Toggle FX Bypass" },
        },
        {
          binding: action.payload.cyclePreset,
          target: { kind: "voice.cyclePreset", label: "Home · Cycle Preset" },
        },
      ];
      for (const { binding, target } of entries) {
        if (!binding || (!binding.sequence && !(binding.events?.length > 0))) {
          continue;
        }
        const id = getMidiTargetKey(target);
        if (!state.hotkeys[id]) {
          state.hotkeys[id] = {
            id,
            binding: {
              ...binding,
              name: target.label ?? binding.name,
            },
            target,
            triggerMode: "toggle",
            invert: false,
            enabled: true,
          };
        }
      }
    },
    removeMidiMappingsForSound: (state, action: PayloadAction<string>) => {
      if (!state.mappings) return;
      for (const [key, mapping] of Object.entries(state.mappings)) {
        if (mapping.target.soundId === action.payload) {
          delete state.mappings[key];
        }
      }
    },
    clearAllMidiMappings: (state) => {
      state.mappings = {};
    },
    hydrateMidiState: (
      state,
      action: PayloadAction<Partial<MidiSliceState>>
    ) => {
      if (typeof action.payload.enabled === "boolean") {
        state.enabled = action.payload.enabled;
      }
      if (typeof action.payload.advancedMode === "boolean") {
        state.advancedMode = action.payload.advancedMode;
      }
      if (action.payload.mappings && typeof action.payload.mappings === "object") {
        state.mappings = action.payload.mappings;
      }
      if (action.payload.hotkeys && typeof action.payload.hotkeys === "object") {
        state.hotkeys = action.payload.hotkeys;
      }
    },
    migrateLegacyMidiBindings: (
      state,
      action: PayloadAction<{
        bindings: Record<string, MidiBinding>;
        enabled?: boolean;
      }>
    ) => {
      if (!state.mappings) {
        state.mappings = {};
      }
      if (Object.keys(state.mappings).length > 0) {
        return;
      }
      if (typeof action.payload.enabled === "boolean") {
        state.enabled = action.payload.enabled;
      }
      for (const [legacyKey, binding] of Object.entries(action.payload.bindings)) {
        if (legacyKey.startsWith("strip:")) {
          const stripId = legacyKey.slice("strip:".length);
          const target: MidiTarget = { kind: "mixer.strip.gain", stripId };
          const id = getMidiTargetKey(target);
          state.mappings[id] = {
            id,
            deviceName: binding.deviceName,
            channel: binding.channel,
            kind: binding.kind,
            control: binding.control,
            target,
            minValue: binding.minDb,
            maxValue: binding.maxDb,
            invert: binding.invert,
            enabled: binding.enabled !== false,
          };
        } else if (legacyKey.startsWith("bus:")) {
          const busId = legacyKey.slice("bus:".length);
          const target: MidiTarget = { kind: "mixer.bus.gain", busId };
          const id = getMidiTargetKey(target);
          state.mappings[id] = {
            id,
            deviceName: binding.deviceName,
            channel: binding.channel,
            kind: binding.kind,
            control: binding.control,
            target,
            minValue: binding.minDb,
            maxValue: binding.maxDb,
            invert: binding.invert,
            enabled: binding.enabled !== false,
          };
        }
      }
    },
  },
});

export const {
  setMidiEnabled,
  setMidiAdvancedMode,
  upsertMidiMapping,
  updateMidiMapping,
  toggleMidiMappingEnabled,
  reassignMidiMapping,
  removeMidiMapping,
  removeMidiMappingsForStrip,
  removeMidiMappingsForSound,
  clearAllMidiMappings,
  hydrateMidiState,
  migrateLegacyMidiBindings,
  upsertHotkeyMapping,
  updateHotkeyMapping,
  toggleHotkeyMappingEnabled,
  removeHotkeyMapping,
  migrateLegacyVoiceHotkeys,
} = midiSlice.actions;

export default midiSlice.reducer;
