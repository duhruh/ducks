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
  published?: boolean;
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

export interface MeterLevel {
  id: string;
  peakLeftDb: number;
  peakRightDb: number;
  active: boolean;
}

export interface MixerMetersResponse {
  strips: MeterLevel[];
  buses: MeterLevel[];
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

export interface GlobalVoiceHotkeys {
  muteMic: KeyBinding | null;
  toggleBypass: KeyBinding | null;
  cyclePreset: KeyBinding | null;
}
