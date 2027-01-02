import type { AlertColor } from "@mui/material";
import type { Edge, Node } from "@xyflow/react";
import type { SerializedKeyEvent } from "./ducksApi";

export type { SerializedKeyEvent };

export interface AudioDevice {
  type: string;
  name: string;
  inputDeviceName?: string;
  outputDeviceName?: string;
  defaultBufferSize?: number;
  bufferSize: number;
  sampleRate: number;
  io?: "UNIMPLEMENTED" | "OUTPUT" | "INPUT" | string;
  outputChannelNames?: string[];
  inputChannelNames?: string[];
  sampleRates?: number[];
  bufferSizes?: number[];
}

export interface PluginParameter {
  name: string;
  value: number;
  defaultValue?: number;
  label?: string;
  numSteps?: number;
  isDiscrete?: boolean;
  isBoolean?: boolean;
  isOrientationInverted?: boolean;
  isAutomatable?: boolean;
  isMetaParameter?: boolean;
}

export interface PluginInfo {
  name: string;
  descriptiveName: string;
  pluginFormatName?: string;
  category?: string;
  manufacturerName?: string;
  version: string;
  fileOrIdentifier?: string;
  id?: number;
  isInstrument?: boolean;
  numInputChannels: number;
  numOutputChannels: number;
  hasSharedContainer?: boolean;
  acceptsMidi?: boolean;
  producesMidi?: boolean;
  state?: string;
  parameters?: PluginParameter[];
}

export interface PortInfo {
  id: string;
  isMidi: boolean;
  type?: "source" | "target";
}

export interface GraphPosition {
  x: number;
  y: number;
}

export type NodeKind =
  | "Plugin"
  | "InputAudio"
  | "OutputAudio"
  | "InputMidi"
  | "OutputMidi";

export interface GraphNodeData extends Record<string, unknown> {
  isLocked: boolean;
  ports: PortInfo[];
  name?: string;
  instance?: PluginInfo;
  index?: number;
  device?: string;
  draggable?: boolean;
  onNodeLocked?: (id: string, data: GraphNodeData) => void;
  isNodePortConnected?: (nodeId: string, portId: string) => boolean;
  isConnectionValid?: (connection: {
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
  }) => boolean;
  onConnect?: (connection: {
    source: string | null;
    target: string | null;
    sourceHandle: string | null;
    targetHandle: string | null;
  }) => void;
  isCurrentGraphRunning?: () => boolean;
  deleteNode?: (node: { id: string }) => void;
  launchPluginEditor?: (id: string, data: GraphNodeData) => void;
}

export interface GraphEdgeData extends Record<string, unknown> {
  onRemoveLine?: (id: string) => void;
}

export type FlowGraphNode = Node<GraphNodeData>;
export type FlowGraphEdge = Edge<GraphEdgeData>;

export interface AudioGraphPortProto {
  nodeId: string;
  channel: number;
  isMidi: boolean;
}

export interface AudioGraphConnectionProto {
  from: AudioGraphPortProto;
  to: AudioGraphPortProto;
}

export interface AudioGraphNodeProto {
  id: string;
  type: NodeKind | string;
  instance: PluginInfo | null;
  position: GraphPosition;
  guiData?: {
    position?: GraphPosition;
    isDraggable?: boolean;
    zoom?: number;
  };
}

export interface AudioGraphProto {
  id: string;
  nodes: AudioGraphNodeProto[];
  connections: AudioGraphConnectionProto[];
}

export interface EditGraphState {
  id: string;
  nodes: FlowGraphNode[];
  connections: FlowGraphEdge[];
}

export interface OwnedGraph {
  uuid?: string;
  name: string;
  owner?: string;
  ownerUsername?: string;
  ownerPhotoUrl?: string;
  published?: boolean;
  description?: string;
  tags?: string[];
  favoriteCount?: number;
  graph: AudioGraphProto;
  createdAt?: string;
  updatedAt?: string;
}

export interface GraphMessage {
  text: string;
  severity: AlertColor;
}

export interface UserInfo {
  uuid?: string;
  email?: string;
  username?: string;
  role?: string;
  photoURL?: string;
}

export interface KeyBinding {
  name: string;
  sequence: string;
  events: SerializedKeyEvent[];
}

export interface SoundItem {
  uuid: string;
  path: string;
  name?: string;
  volume: number;
}

export interface PlaybackDeviceInfo {
  deviceId: string;
  label: string;
}

export interface AudioAppInfo {
  pid: number;
  processName: string;
  displayName: string;
  currentOutputDevice?: string;
  persistedOutputDevice?: string;
}

export type MixerSourceKind =
  | "MIXER_SOURCE_NONE"
  | "MIXER_SOURCE_DEVICE"
  | "MIXER_SOURCE_APP"
  | "MIXER_SOURCE_SOUNDBOARD";

export interface MixerStripConfig {
  id: string;
  name: string;
  sourceKind: MixerSourceKind;
  deviceType: string;
  deviceName: string;
  appPid: number;
  appName: string;
  gainDb: number;
  muted: boolean;
  solo: boolean;
  mono: boolean;
  routes: string[];
  graphId: string;
  fxBypass: boolean;
}

export interface MixerBusConfig {
  id: string;
  name: string;
  deviceType: string;
  deviceName: string;
  gainDb: number;
  muted: boolean;
}

export interface MixerState {
  enabled: boolean;
  strips: MixerStripConfig[];
  buses: MixerBusConfig[];
}

export type MidiMessageKind = "cc" | "pitchbend" | "note";
export type MidiTriggerMode = "toggle" | "hold";

export type MidiTargetKind =
  | "mixer.strip.gain"
  | "mixer.strip.mute"
  | "mixer.strip.solo"
  | "mixer.strip.mono"
  | "mixer.strip.route"
  | "mixer.strip.fxBypass"
  | "mixer.bus.gain"
  | "mixer.bus.mute"
  | "soundboard.play"
  | "graph.param"
  | "voice.mute"
  | "voice.bypass"
  | "voice.cyclePreset";

export interface MidiTarget {
  kind: MidiTargetKind;
  stripId?: string;
  busId?: string;
  soundId?: string;
  graphId?: string;
  nodeId?: string;
  paramName?: string;
  label?: string;
}

export interface MidiMapping {
  /** Deterministic key produced by getMidiTargetKey(target). */
  id: string;
  /** Stable Web MIDI input name so bindings survive USB reconnects/reboots. */
  deviceName: string;
  /** MIDI channel (0-15), or -1 to match any MIDI channel. */
  channel: number;
  /** MIDI message type (CC, 14-bit Pitch Bend, or Note On/Off). */
  kind: MidiMessageKind;
  /** CC number (0-127), Note number (0-127), or 0 for Pitch Bend. */
  control: number;
  /** Target control in Ducks (mixer, soundboard, or graph/VST parameter). */
  target: MidiTarget;
  /** Minimum output value (e.g. -60 for mixer dB, 0 for normalized DSP params). */
  minValue: number;
  /** Maximum output value (e.g. 0 or +12 for mixer dB, 1 for normalized DSP params). */
  maxValue: number;
  /** Invert continuous direction or invert Hold (Push-to-Talk vs Push-to-Mute). */
  invert?: boolean;
  /** Button/pad behavior: "toggle" flips on press, "hold" activates while held. */
  triggerMode?: MidiTriggerMode;
  /** Whether this mapping is active (defaults to true when omitted). */
  enabled?: boolean;
}

export interface HotkeyMapping {
  /** Deterministic key produced by getMidiTargetKey(target). */
  id: string;
  /** Captured keyboard shortcut (works in-window and globally via native hotkeys in Electron). */
  binding: KeyBinding;
  /** Target control in Ducks (mixer trigger, voice action, or graph bool param). */
  target: MidiTarget;
  /** Button behavior: "toggle" flips on press, "hold" activates while held. */
  triggerMode?: MidiTriggerMode;
  /** Invert Hold mode (Push-to-Talk vs Push-to-Mute). */
  invert?: boolean;
  /** Whether this mapping is active (defaults to true when omitted). */
  enabled?: boolean;
}

/** Legacy mixer-only binding shape kept for automatic migration into midi.mappings. */
export interface MidiBinding {
  /** Stable Web MIDI input name so bindings survive USB reconnects/reboots. */
  deviceName: string;
  /** MIDI channel (0-15), or -1 to match any MIDI channel. */
  channel: number;
  /** Continuous message type supported for fader control. */
  kind: MidiMessageKind;
  /** CC number (0-127) for "cc", or 0 for "pitchbend". */
  control: number;
  /** Minimum dB gain mapped to MIDI value 0. */
  minDb: number;
  /** Maximum dB gain mapped to MIDI max value (127 or 16383). */
  maxDb: number;
  /** Optional polarity inversion. */
  invert?: boolean;
  /** Whether this binding is currently active (defaults to true when omitted). */
  enabled?: boolean;
}

export interface MeterLevel {
  id: string;
  peakLeftDb: number;
  peakRightDb: number;
  active: boolean;
}

export interface ActiveSoundboardClip {
  clipId: string;
  progress: number;
}

export interface MixerMetersResponse {
  strips: MeterLevel[];
  buses: MeterLevel[];
  activeClips?: ActiveSoundboardClip[];
}

export interface MidiInputPortStatus {
  id: string;
  name: string;
  opened: boolean;
  error?: string;
}

export interface MidiEventResponse {
  devices?: MidiInputPortStatus[];
  hasDevicesSnapshot?: boolean;
  deviceName?: string;
  data?: Uint8Array | ArrayBuffer | number[] | { data?: number[] };
}

export interface NodeMeter {
  nodeId: string;
  pluginName: string;
  gainReductionDb: number;
}

export interface NodeMetersResponse {
  nodes: NodeMeter[];
}

export type MicCheckAction =
  | "MIC_CHECK_STATUS"
  | "MIC_CHECK_RECORD"
  | "MIC_CHECK_LOOP"
  | "MIC_CHECK_STOP"
  | "MIC_CHECK_CALIBRATE";

export interface MicCheckResponse {
  phase: string;
  progress: number;
  durationSec: number;
  noiseFloorDb: number;
  speechRmsDb: number;
  speechPeakDb: number;
  suggestedGateThresholdDb: number;
  suggestedCompThresholdDb: number;
  suggestedCompMakeupDb: number;
  suggestedDenoiseStrength: number;
  hasRecording: boolean;
}

export interface VirtualDriverStatus {
  driverInstalled: boolean;
  detectedVirtualDevices: string[];
  sharedMemoryPrefix: string;
}

export interface RouteAppToDeviceResponse {
  applied: boolean;
  message: string;
}

export type SystemDefaultAudioRole =
  | "SYSTEM_DEFAULT_PLAYBACK"
  | "SYSTEM_DEFAULT_COMMS_PLAYBACK"
  | "SYSTEM_DEFAULT_RECORDING"
  | "SYSTEM_DEFAULT_COMMS_RECORDING";

export interface SystemDefaultAudioDevices {
  defaultPlayback: string;
  defaultCommsPlayback: string;
  defaultRecording: string;
  defaultCommsRecording: string;
  supported: boolean;
}

export interface SetSystemDefaultAudioDeviceResponse {
  applied: boolean;
  message: string;
  defaults?: SystemDefaultAudioDevices;
}

export interface GlobalVoiceHotkeys {
  muteMic: KeyBinding | null;
  toggleBypass: KeyBinding | null;
  cyclePreset: KeyBinding | null;
}
