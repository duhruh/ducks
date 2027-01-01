import { NodeEnums } from "../core/Serializer";
import type {
  AudioGraphConnectionProto,
  AudioGraphProto,
  OwnedGraph,
  PluginInfo,
  SoundItem,
  UserInfo,
} from "../types/models";

export const DEMO_USER: UserInfo = {
  uuid: "demo-user-001",
  username: "DJ Quack",
  email: "quack@ducks.audio",
  role: "pro",
};

export const DEMO_PLUGINS: PluginInfo[] = [
  {
    name: "ReaGate",
    descriptiveName: "ReaGate (Cockos)",
    pluginFormatName: "VST3",
    category: "Dynamics",
    manufacturerName: "Cockos",
    version: "2.4.1",
    fileOrIdentifier: "C:/Program Files/Common Files/VST3/reagate-standalone.vst3",
    id: 101,
    isInstrument: false,
    numInputChannels: 2,
    numOutputChannels: 2,
    acceptsMidi: false,
    producesMidi: false,
    parameters: [
      { name: "Threshold", value: 0.28, defaultValue: 0.2, label: "dB" },
      { name: "Attack", value: 0.05, defaultValue: 0.05, label: "ms" },
      { name: "Release", value: 0.32, defaultValue: 0.3, label: "ms" },
    ],
  },
  {
    name: "ReaEQ",
    descriptiveName: "ReaEQ (Cockos)",
    pluginFormatName: "VST3",
    category: "EQ",
    manufacturerName: "Cockos",
    version: "2.4.1",
    fileOrIdentifier: "C:/Program Files/Common Files/VST3/reaeq-standalone.vst3",
    id: 102,
    isInstrument: false,
    numInputChannels: 2,
    numOutputChannels: 2,
    acceptsMidi: false,
    producesMidi: false,
    parameters: [
      { name: "Low Cut", value: 0.14, defaultValue: 0.1, label: "Hz" },
      { name: "Mid Gain", value: 0.54, defaultValue: 0.5, label: "dB" },
      { name: "Air Shelf", value: 0.62, defaultValue: 0.5, label: "dB" },
    ],
  },
  {
    name: "ReaComp",
    descriptiveName: "ReaComp (Cockos)",
    pluginFormatName: "VST3",
    category: "Dynamics",
    manufacturerName: "Cockos",
    version: "2.4.1",
    fileOrIdentifier: "C:/Program Files/Common Files/VST3/reacomp-standalone.vst3",
    id: 103,
    isInstrument: false,
    numInputChannels: 2,
    numOutputChannels: 2,
    acceptsMidi: false,
    producesMidi: false,
    parameters: [
      { name: "Threshold", value: 0.44, defaultValue: 0.5, label: "dB" },
      { name: "Ratio", value: 0.36, defaultValue: 0.25, label: ":1" },
      { name: "Makeup", value: 0.58, defaultValue: 0.5, label: "dB" },
    ],
  },
  {
    name: "Valhalla VintageVerb",
    descriptiveName: "Valhalla VintageVerb",
    pluginFormatName: "VST3",
    category: "Reverb",
    manufacturerName: "Valhalla DSP",
    version: "4.0.5",
    fileOrIdentifier: "C:/Program Files/Common Files/VST3/ValhallaVintageVerb.vst3",
    id: 104,
    isInstrument: false,
    numInputChannels: 2,
    numOutputChannels: 2,
    acceptsMidi: false,
    producesMidi: false,
    parameters: [
      { name: "Mix", value: 0.34, defaultValue: 0.5, label: "%" },
      { name: "Decay", value: 0.48, defaultValue: 0.4, label: "s" },
      { name: "PreDelay", value: 0.18, defaultValue: 0.12, label: "ms" },
    ],
  },
  {
    name: "OTT",
    descriptiveName: "OTT Multiband Compressor",
    pluginFormatName: "VST3",
    category: "Dynamics",
    manufacturerName: "Xfer Records",
    version: "1.35",
    fileOrIdentifier: "C:/Program Files/Common Files/VST3/OTT.vst3",
    id: 105,
    isInstrument: false,
    numInputChannels: 2,
    numOutputChannels: 2,
    acceptsMidi: false,
    producesMidi: false,
    parameters: [
      { name: "Depth", value: 0.35, defaultValue: 1.0, label: "%" },
      { name: "Time", value: 0.45, defaultValue: 0.5, label: "%" },
      { name: "Out Gain", value: 0.56, defaultValue: 0.5, label: "dB" },
    ],
  },
  {
    name: "FabFilter Pro-Q 3",
    descriptiveName: "FabFilter Pro-Q 3",
    pluginFormatName: "VST3",
    category: "EQ",
    manufacturerName: "FabFilter",
    version: "3.24",
    fileOrIdentifier: "C:/Program Files/Common Files/VST3/FabFilter Pro-Q 3.vst3",
    id: 106,
    isInstrument: false,
    numInputChannels: 2,
    numOutputChannels: 2,
    acceptsMidi: false,
    producesMidi: false,
    parameters: [
      { name: "Output Level", value: 0.5, defaultValue: 0.5, label: "dB" },
      { name: "Band 1 Gain", value: 0.55, defaultValue: 0.5, label: "dB" },
      { name: "Band 2 Freq", value: 0.68, defaultValue: 0.5, label: "Hz" },
    ],
  },
  {
    name: "Serum",
    descriptiveName: "Serum Wavetable Synth",
    pluginFormatName: "VST3",
    category: "Instrument",
    manufacturerName: "Xfer Records",
    version: "1.36b8",
    fileOrIdentifier: "C:/Program Files/Common Files/VST3/Serum_x64.vst3",
    id: 107,
    isInstrument: true,
    numInputChannels: 0,
    numOutputChannels: 2,
    acceptsMidi: true,
    producesMidi: false,
    parameters: [
      { name: "Master Vol", value: 0.72, defaultValue: 0.75, label: "dB" },
      { name: "Cutoff", value: 0.61, defaultValue: 0.5, label: "Hz" },
      { name: "Resonance", value: 0.24, defaultValue: 0.1, label: "%" },
    ],
  },
  {
    name: "Vital",
    descriptiveName: "Vital Spectral Warping Synth",
    pluginFormatName: "VST3",
    category: "Instrument",
    manufacturerName: "Vital Audio",
    version: "1.5.5",
    fileOrIdentifier: "C:/Program Files/Common Files/VST3/Vital.vst3",
    id: 108,
    isInstrument: true,
    numInputChannels: 0,
    numOutputChannels: 2,
    acceptsMidi: true,
    producesMidi: false,
    parameters: [
      { name: "Volume", value: 0.7, defaultValue: 0.7, label: "dB" },
      { name: "Filter Cutoff", value: 0.52, defaultValue: 0.5, label: "Hz" },
      { name: "Chorus Mix", value: 0.29, defaultValue: 0.25, label: "%" },
    ],
  },
];

const pluginByName = (name: string): PluginInfo =>
  DEMO_PLUGINS.find((p) => p.name === name) ?? DEMO_PLUGINS[0];

const stereoLink = (fromId: string, toId: string): AudioGraphConnectionProto[] => [
  {
    from: { nodeId: fromId, channel: 0, isMidi: false },
    to: { nodeId: toId, channel: 0, isMidi: false },
  },
  {
    from: { nodeId: fromId, channel: 1, isMidi: false },
    to: { nodeId: toId, channel: 1, isMidi: false },
  },
];

const midiLink = (fromId: string, toId: string): AudioGraphConnectionProto => ({
  from: { nodeId: fromId, channel: 69, isMidi: true },
  to: { nodeId: toId, channel: 69, isMidi: true },
});

export const DEMO_SAVED_GRAPHS: AudioGraphProto[] = [
  {
    id: "Podcast Vocal Chain",
    nodes: [
      {
        id: "audio-input",
        type: NodeEnums.InputAudio,
        instance: null,
        position: { x: 40, y: 120 },
      },
      {
        id: "node-reagate-1",
        type: NodeEnums.Plugin,
        instance: pluginByName("ReaGate"),
        position: { x: 410, y: 120 },
      },
      {
        id: "node-reaeq-1",
        type: NodeEnums.Plugin,
        instance: pluginByName("ReaEQ"),
        position: { x: 780, y: 120 },
      },
      {
        id: "node-reacomp-1",
        type: NodeEnums.Plugin,
        instance: pluginByName("ReaComp"),
        position: { x: 1150, y: 120 },
      },
      {
        id: "audio-output",
        type: NodeEnums.OutputAudio,
        instance: null,
        position: { x: 1520, y: 120 },
      },
    ],
    connections: [
      ...stereoLink("audio-input", "node-reagate-1"),
      ...stereoLink("node-reagate-1", "node-reaeq-1"),
      ...stereoLink("node-reaeq-1", "node-reacomp-1"),
      ...stereoLink("node-reacomp-1", "audio-output"),
    ],
  },
  {
    id: "Synthwave Live Rig",
    nodes: [
      {
        id: "midi-input",
        type: NodeEnums.InputMidi,
        instance: null,
        position: { x: 40, y: 140 },
      },
      {
        id: "node-serum-1",
        type: NodeEnums.Plugin,
        instance: pluginByName("Serum"),
        position: { x: 410, y: 140 },
      },
      {
        id: "node-verb-1",
        type: NodeEnums.Plugin,
        instance: pluginByName("Valhalla VintageVerb"),
        position: { x: 780, y: 140 },
      },
      {
        id: "node-proq-1",
        type: NodeEnums.Plugin,
        instance: pluginByName("FabFilter Pro-Q 3"),
        position: { x: 1150, y: 140 },
      },
      {
        id: "audio-output",
        type: NodeEnums.OutputAudio,
        instance: null,
        position: { x: 1520, y: 140 },
      },
    ],
    connections: [
      midiLink("midi-input", "node-serum-1"),
      ...stereoLink("node-serum-1", "node-verb-1"),
      ...stereoLink("node-verb-1", "node-proq-1"),
      ...stereoLink("node-proq-1", "audio-output"),
    ],
  },
  {
    id: "Lo-Fi Guitar Bus",
    nodes: [
      {
        id: "audio-input",
        type: NodeEnums.InputAudio,
        instance: null,
        position: { x: 40, y: 120 },
      },
      {
        id: "node-reacomp-2",
        type: NodeEnums.Plugin,
        instance: pluginByName("ReaComp"),
        position: { x: 410, y: 120 },
      },
      {
        id: "node-verb-2",
        type: NodeEnums.Plugin,
        instance: pluginByName("Valhalla VintageVerb"),
        position: { x: 780, y: 120 },
      },
      {
        id: "audio-output",
        type: NodeEnums.OutputAudio,
        instance: null,
        position: { x: 1150, y: 120 },
      },
    ],
    connections: [
      ...stereoLink("audio-input", "node-reacomp-2"),
      ...stereoLink("node-reacomp-2", "node-verb-2"),
      ...stereoLink("node-verb-2", "audio-output"),
    ],
  },
  {
    id: "Streaming Master Deck",
    nodes: [
      {
        id: "audio-input",
        type: NodeEnums.InputAudio,
        instance: null,
        position: { x: 40, y: 120 },
      },
      {
        id: "node-proq-2",
        type: NodeEnums.Plugin,
        instance: pluginByName("FabFilter Pro-Q 3"),
        position: { x: 410, y: 120 },
      },
      {
        id: "node-ott-1",
        type: NodeEnums.Plugin,
        instance: pluginByName("OTT"),
        position: { x: 780, y: 120 },
      },
      {
        id: "node-reacomp-3",
        type: NodeEnums.Plugin,
        instance: pluginByName("ReaComp"),
        position: { x: 1150, y: 120 },
      },
      {
        id: "audio-output",
        type: NodeEnums.OutputAudio,
        instance: null,
        position: { x: 1520, y: 120 },
      },
    ],
    connections: [
      ...stereoLink("audio-input", "node-proq-2"),
      ...stereoLink("node-proq-2", "node-ott-1"),
      ...stereoLink("node-ott-1", "node-reacomp-3"),
      ...stereoLink("node-reacomp-3", "audio-output"),
    ],
  },
];

export interface DemoCommunityMeta {
  description: string;
  tags: string[];
}

export const DEMO_COMMUNITY_META: Record<string, DemoCommunityMeta> = {
  "comm-001": {
    description: "Warm broadcast voice chain with gentle gate, presence EQ, and leveling.",
    tags: ["Vocal", "Broadcast"],
  },
  "comm-002": {
    description: "Lush 80s analog pad rig driven by MIDI into Serum and wide hall reverb.",
    tags: ["Synth", "Live"],
  },
  "comm-003": {
    description: "Punchy multiband glue and dynamic EQ tuned for streaming loudness targets.",
    tags: ["Mastering", "Loudness"],
  },
  "comm-004": {
    description: "Crisp Discord and stream mic strip that tames keyboard clicks and plosives.",
    tags: ["Vocal", "Stream"],
  },
  "comm-005": {
    description: "Shimmering Vital lead stack with parallel OTT snap and surgical top-end control.",
    tags: ["Synth", "EDM"],
  },
  "comm-006": {
    description: "Transparent acoustic and master bus polish with subtle plate tail.",
    tags: ["Mastering", "Bus"],
  },
};

export const DEMO_COMMUNITY_GRAPHS: OwnedGraph[] = [
  {
    uuid: "comm-001",
    name: "Studio Broadcast Voice",
    owner: "mallard_mix",
    ownerUsername: "mallard_mix",
    ownerPhotoUrl: "https://duhruh.me/ducks/assets/avatars/studio-mic.svg",
    published: true,
    createdAt: "2026-10-12T18:20:00Z",
    updatedAt: "2026-11-04T09:15:00Z",
    graph: DEMO_SAVED_GRAPHS[0],
  },
  {
    uuid: "comm-002",
    name: "Neon Horizon Synth Rig",
    owner: "wave_runner",
    ownerUsername: "wave_runner",
    ownerPhotoUrl: "https://duhruh.me/ducks/assets/avatars/neon-duck.svg",
    published: true,
    createdAt: "2026-09-28T22:05:00Z",
    updatedAt: "2026-11-11T14:40:00Z",
    graph: DEMO_SAVED_GRAPHS[1],
  },
  {
    uuid: "comm-003",
    name: "OTT Streaming Master",
    owner: "sub_duck",
    ownerUsername: "sub_duck",
    ownerPhotoUrl: "https://duhruh.me/ducks/assets/avatars/gold-duck.svg",
    published: true,
    createdAt: "2026-10-03T11:30:00Z",
    updatedAt: "2026-11-18T16:10:00Z",
    graph: DEMO_SAVED_GRAPHS[3],
  },
  {
    uuid: "comm-004",
    name: "Crisp Podcast Mic Strip",
    owner: "echo_pond",
    ownerUsername: "echo_pond",
    ownerPhotoUrl: "https://duhruh.me/ducks/assets/avatars/headphones.svg",
    published: true,
    createdAt: "2026-08-19T15:00:00Z",
    updatedAt: "2026-10-29T19:45:00Z",
    graph: {
      id: "Crisp Podcast Mic Strip",
      nodes: [
        {
          id: "audio-input",
          type: NodeEnums.InputAudio,
          instance: null,
          position: { x: 40, y: 120 },
        },
        {
          id: "comm4-gate",
          type: NodeEnums.Plugin,
          instance: pluginByName("ReaGate"),
          position: { x: 410, y: 120 },
        },
        {
          id: "comm4-proq",
          type: NodeEnums.Plugin,
          instance: pluginByName("FabFilter Pro-Q 3"),
          position: { x: 780, y: 120 },
        },
        {
          id: "comm4-comp",
          type: NodeEnums.Plugin,
          instance: pluginByName("ReaComp"),
          position: { x: 1150, y: 120 },
        },
        {
          id: "audio-output",
          type: NodeEnums.OutputAudio,
          instance: null,
          position: { x: 1520, y: 120 },
        },
      ],
      connections: [
        ...stereoLink("audio-input", "comm4-gate"),
        ...stereoLink("comm4-gate", "comm4-proq"),
        ...stereoLink("comm4-proq", "comm4-comp"),
        ...stereoLink("comm4-comp", "audio-output"),
      ],
    },
  },
  {
    uuid: "comm-005",
    name: "Vital Supersaw Lead",
    owner: "analog_quack",
    ownerUsername: "analog_quack",
    ownerPhotoUrl: "https://duhruh.me/ducks/assets/avatars/waveform.svg",
    published: true,
    createdAt: "2026-10-22T20:10:00Z",
    updatedAt: "2026-11-20T08:30:00Z",
    graph: {
      id: "Vital Supersaw Lead",
      nodes: [
        {
          id: "midi-input",
          type: NodeEnums.InputMidi,
          instance: null,
          position: { x: 40, y: 140 },
        },
        {
          id: "comm5-vital",
          type: NodeEnums.Plugin,
          instance: pluginByName("Vital"),
          position: { x: 410, y: 140 },
        },
        {
          id: "comm5-ott",
          type: NodeEnums.Plugin,
          instance: pluginByName("OTT"),
          position: { x: 780, y: 140 },
        },
        {
          id: "comm5-verb",
          type: NodeEnums.Plugin,
          instance: pluginByName("Valhalla VintageVerb"),
          position: { x: 1150, y: 140 },
        },
        {
          id: "audio-output",
          type: NodeEnums.OutputAudio,
          instance: null,
          position: { x: 1520, y: 140 },
        },
      ],
      connections: [
        midiLink("midi-input", "comm5-vital"),
        ...stereoLink("comm5-vital", "comm5-ott"),
        ...stereoLink("comm5-ott", "comm5-verb"),
        ...stereoLink("comm5-verb", "audio-output"),
      ],
    },
  },
  {
    uuid: "comm-006",
    name: "Velvet Master Bus",
    owner: "feathered_dsp",
    ownerUsername: "feathered_dsp",
    ownerPhotoUrl: "https://duhruh.me/ducks/assets/avatars/vinyl.svg",
    published: true,
    createdAt: "2026-09-14T13:50:00Z",
    updatedAt: "2026-11-15T17:20:00Z",
    graph: {
      id: "Velvet Master Bus",
      nodes: [
        {
          id: "audio-input",
          type: NodeEnums.InputAudio,
          instance: null,
          position: { x: 40, y: 120 },
        },
        {
          id: "comm6-proq",
          type: NodeEnums.Plugin,
          instance: pluginByName("FabFilter Pro-Q 3"),
          position: { x: 410, y: 120 },
        },
        {
          id: "comm6-comp",
          type: NodeEnums.Plugin,
          instance: pluginByName("ReaComp"),
          position: { x: 780, y: 120 },
        },
        {
          id: "comm6-verb",
          type: NodeEnums.Plugin,
          instance: pluginByName("Valhalla VintageVerb"),
          position: { x: 1150, y: 120 },
        },
        {
          id: "audio-output",
          type: NodeEnums.OutputAudio,
          instance: null,
          position: { x: 1520, y: 120 },
        },
      ],
      connections: [
        ...stereoLink("audio-input", "comm6-proq"),
        ...stereoLink("comm6-proq", "comm6-comp"),
        ...stereoLink("comm6-comp", "comm6-verb"),
        ...stereoLink("comm6-verb", "audio-output"),
      ],
    },
  },
];

export interface DemoSoundMeta {
  uuid: string;
  label: string;
  category: string;
  color: string;
  durationSec: number;
}

export const DEMO_SOUND_META: DemoSoundMeta[] = [
  {
    uuid: "demo-sound-1",
    label: "Airhorn Drop",
    category: "Hype",
    color: "#ffd43b",
    durationSec: 2.1,
  },
  {
    uuid: "demo-sound-2",
    label: "Quack Alert",
    category: "Signature",
    color: "#2979ff",
    durationSec: 0.7,
  },
  {
    uuid: "demo-sound-3",
    label: "Rimshot",
    category: "FX",
    color: "#22c55e",
    durationSec: 1.4,
  },
  {
    uuid: "demo-sound-4",
    label: "Crowd Cheer",
    category: "Ambience",
    color: "#60a5fa",
    durationSec: 3.8,
  },
  {
    uuid: "demo-sound-5",
    label: "Sub Boom",
    category: "Bass",
    color: "#f43f5e",
    durationSec: 2.4,
  },
  {
    uuid: "demo-sound-6",
    label: "Transition Swoosh",
    category: "FX",
    color: "#a3e635",
    durationSec: 1.2,
  },
];

export const DEMO_SOUNDS: SoundItem[] = DEMO_SOUND_META.map((item) => ({
  uuid: item.uuid,
  path: `demo://${item.label.toLowerCase().replace(/\s+/g, "-")}.wav`,
  volume: 0.8,
}));

/**
 * Generates a smooth, musical multi-band spectrum frame with bass kick pulses,
 * expressive mid-range formants, presence peaks, and gentle air shimmer.
 */
export function sampleDemoSpectrum(timeSec: number, bucketCount = 32): number[] {
  const out = new Array<number>(bucketCount);

  // ~124 BPM beat cycle for bass kick punch
  const beatPhase = (timeSec * (124 / 60)) % 1;
  const kickEnv = Math.exp(-beatPhase * 5.2);
  const snarePhase = (timeSec * (124 / 120) + 0.5) % 1;
  const snareEnv = Math.exp(-snarePhase * 9.0) * 0.65;

  // Slow song macro dynamics
  const macro = 0.88 + 0.16 * Math.sin(timeSec * 0.43);

  for (let i = 0; i < bucketCount; i++) {
    const pos = bucketCount > 1 ? i / (bucketCount - 1) : 0;

    // Bass bump (63 - 250 Hz)
    const bassWeight = Math.exp(-Math.pow((pos - 0.08) / 0.15, 2));
    const bass =
      bassWeight *
      (0.38 + 0.48 * kickEnv + 0.14 * Math.sin(timeSec * 3.1 + i * 0.7));

    // Vocal / synth body (250 - 1.5 kHz)
    const midCenter = 0.36 + 0.08 * Math.sin(timeSec * 0.7);
    const midWeight = Math.exp(-Math.pow((pos - midCenter) / 0.19, 2));
    const midWave =
      0.52 +
      0.34 * Math.sin(timeSec * 4.2 + i * 0.65) +
      0.18 * Math.cos(timeSec * 6.7 - i * 0.45);
    const mid = midWeight * (0.34 + 0.48 * midWave);

    // Presence peak (2k - 4k Hz) with lively orange/red harmonic spikes
    const presCenter = 0.64 + 0.04 * Math.sin(timeSec * 1.15);
    const presWeight = Math.exp(-Math.pow((pos - presCenter) / 0.13, 2));
    const presSpike =
      0.56 +
      0.38 * Math.sin(timeSec * 5.4 + i * 1.1) +
      0.18 * Math.cos(timeSec * 9.3 + i * 0.8);
    const presence = presWeight * (0.46 + 0.68 * presSpike + 0.28 * snareEnv);

    // Sparkling highs / air rolloff (6k - 18k Hz)
    const airRolloff = Math.pow(Math.max(0, 1 - Math.max(0, pos - 0.7) / 0.34), 1.6);
    const shimmer =
      (0.22 + 0.32 * snareEnv) *
      airRolloff *
      (0.55 + 0.45 * Math.sin(timeSec * 8.1 + i * 1.9));

    // Subtle per-column ripple so adjacent LED bars dance organically
    const ripple =
      0.1 *
      (0.5 + 0.5 * Math.sin(timeSec * 7.3 + i * 2.13)) *
      (1 - 0.65 * Math.max(0, pos - 0.78));

    const val = (bass + mid + presence + shimmer + ripple) * macro;
    out[i] = Math.max(0.03, Math.min(1, val));
  }

  return out;
}
