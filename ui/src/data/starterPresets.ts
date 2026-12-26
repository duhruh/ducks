import type {
  AudioGraphConnectionProto,
  AudioGraphNodeProto,
  AudioGraphProto,
} from "../types/models";
import { buildBuiltinPluginInfo } from "./builtinPlugins";

export interface StarterPreset {
  id: string;
  name: string;
  tagline: string;
  recommendedFor: string;
  accentColor: string;
  graph: AudioGraphProto;
}

interface ChainStage {
  nodeId: string;
  pluginName: string;
  overrides?: Record<string, number>;
}

function buildLinearStereoGraph(id: string, stages: ChainStage[]): AudioGraphProto {
  const nodes: AudioGraphNodeProto[] = [
    {
      id: "audio-input",
      type: "InputAudio",
      instance: null,
      position: { x: 40, y: 180 },
    },
  ];

  const colSpacing = 310;
  stages.forEach((stage, idx) => {
    nodes.push({
      id: stage.nodeId,
      type: "Plugin",
      instance: buildBuiltinPluginInfo(stage.pluginName, stage.overrides),
      position: {
        x: 40 + (idx + 1) * colSpacing,
        y: idx % 2 === 0 ? 120 : 220,
      },
    });
  });

  nodes.push({
    id: "audio-output",
    type: "OutputAudio",
    instance: null,
    position: {
      x: 40 + (stages.length + 1) * colSpacing,
      y: 180,
    },
  });

  const connections: AudioGraphConnectionProto[] = [];
  const nodeIds = ["audio-input", ...stages.map((s) => s.nodeId), "audio-output"];
  for (let i = 0; i < nodeIds.length - 1; i++) {
    const fromId = nodeIds[i];
    const toId = nodeIds[i + 1];
    connections.push(
      {
        from: { nodeId: fromId, channel: 0, isMidi: false },
        to: { nodeId: toId, channel: 0, isMidi: false },
      },
      {
        from: { nodeId: fromId, channel: 1, isMidi: false },
        to: { nodeId: toId, channel: 1, isMidi: false },
      }
    );
  }

  return {
    id,
    nodes,
    connections,
  };
}

export const STARTER_PRESETS: StarterPreset[] = [
  {
    id: "broadcast-voice",
    name: "Broadcast Voice",
    tagline: "Warm, radio-ready vocal chain with balanced dynamics and gentle noise cleanup.",
    recommendedFor: "Dynamic mics (SM7B, PodMic, MV7)",
    accentColor: "#ffd43b",
    graph: buildLinearStereoGraph("Broadcast Voice", [
      {
        nodeId: "bv-denoise",
        pluginName: "Ducks Denoise",
        overrides: { Mode: 0, Strength: 65, "High-Pass": 80 },
      },
      {
        nodeId: "bv-gate",
        pluginName: "Ducks Gate",
        overrides: { Threshold: -44, Range: -22, Ratio: 2.8, Attack: 4, Hold: 90, Release: 170 },
      },
      {
        nodeId: "bv-eq",
        pluginName: "Ducks EQ",
        overrides: { "High-Pass": 80, "Low Gain": 2.5, "Mid Freq": 350, "Mid Gain": -2.5, "High Gain": 3.0 },
      },
      {
        nodeId: "bv-comp",
        pluginName: "Ducks Comp",
        overrides: { Threshold: -20, Ratio: 3.2, Attack: 10, Release: 120, Makeup: 6.0, Mix: 100 },
      },
      {
        nodeId: "bv-deesser",
        pluginName: "Ducks De-Esser",
        overrides: { Threshold: -22, Frequency: 6500, Range: 6.0 },
      },
      {
        nodeId: "bv-limiter",
        pluginName: "Ducks Limiter",
        overrides: { "Input Gain": 0, Ceiling: -1.0, Release: 80 },
      },
    ]),
  },
  {
    id: "clean-calls",
    name: "Clean Calls & Discord",
    tagline: "Aggressive AI noise removal kills fans, typing, and room echo for crystal-clear calls.",
    recommendedFor: "Headsets, gaming mics & laptops",
    accentColor: "#22c55e",
    graph: buildLinearStereoGraph("Clean Calls & Discord", [
      {
        nodeId: "cc-denoise",
        pluginName: "Ducks Denoise",
        overrides: { Mode: 0, Strength: 92, "High-Pass": 95 },
      },
      {
        nodeId: "cc-gate",
        pluginName: "Ducks Gate",
        overrides: { Threshold: -40, Range: -30, Ratio: 4.0, Attack: 3, Hold: 70, Release: 140 },
      },
      {
        nodeId: "cc-eq",
        pluginName: "Ducks EQ",
        overrides: { "High-Pass": 95, "Low Gain": 1.0, "Mid Freq": 400, "Mid Gain": -2.0, "High Gain": 2.5 },
      },
      {
        nodeId: "cc-comp",
        pluginName: "Ducks Comp",
        overrides: { Threshold: -22, Ratio: 4.0, Attack: 8, Release: 110, Makeup: 7.0, Mix: 100 },
      },
      {
        nodeId: "cc-limiter",
        pluginName: "Ducks Limiter",
        overrides: { "Input Gain": 0, Ceiling: -1.0, Release: 70 },
      },
    ]),
  },
  {
    id: "studio-condenser",
    name: "Studio Condenser",
    tagline: "Natural, open tone using our in-house Studio spectral denoiser and smooth sibilance control.",
    recommendedFor: "XLR condensers in quiet rooms",
    accentColor: "#60a5fa",
    graph: buildLinearStereoGraph("Studio Condenser", [
      {
        nodeId: "sc-denoise",
        pluginName: "Ducks Denoise",
        overrides: { Mode: 1, Strength: 55, "High-Pass": 70 },
      },
      {
        nodeId: "sc-gate",
        pluginName: "Ducks Gate",
        overrides: { Threshold: -48, Range: -18, Ratio: 2.2, Attack: 6, Hold: 110, Release: 200 },
      },
      {
        nodeId: "sc-deesser",
        pluginName: "Ducks De-Esser",
        overrides: { Threshold: -20, Frequency: 7000, Range: 7.0 },
      },
      {
        nodeId: "sc-comp",
        pluginName: "Ducks Comp",
        overrides: { Threshold: -18, Ratio: 2.5, Attack: 14, Release: 140, Makeup: 4.0, Mix: 100 },
      },
      {
        nodeId: "sc-limiter",
        pluginName: "Ducks Limiter",
        overrides: { "Input Gain": 0, Ceiling: -1.0, Release: 90 },
      },
    ]),
  },
  {
    id: "late-night-whisper",
    name: "Late-Night Whisper",
    tagline: "High gain & tighter leveling with strong click suppression so quiet speech stays clear.",
    recommendedFor: "Late-night gaming & quiet speaking",
    accentColor: "#c084fc",
    graph: buildLinearStereoGraph("Late-Night Whisper", [
      {
        nodeId: "ln-denoise",
        pluginName: "Ducks Denoise",
        overrides: { Mode: 0, Strength: 95, "High-Pass": 90 },
      },
      {
        nodeId: "ln-gate",
        pluginName: "Ducks Gate",
        overrides: { Threshold: -48, Range: -28, Ratio: 3.5, Attack: 3, Hold: 100, Release: 160 },
      },
      {
        nodeId: "ln-comp",
        pluginName: "Ducks Comp",
        overrides: { Threshold: -28, Ratio: 5.0, Attack: 6, Release: 130, Makeup: 12.0, Mix: 100 },
      },
      {
        nodeId: "ln-limiter",
        pluginName: "Ducks Limiter",
        overrides: { "Input Gain": 0, Ceiling: -1.0, Release: 70 },
      },
    ]),
  },
];
