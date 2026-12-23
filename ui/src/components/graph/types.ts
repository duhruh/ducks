import type { EdgeTypes, NodeTypes } from "@xyflow/react";
import Serializer, { NodeEnums } from "../../core/Serializer";
import type { GraphPosition } from "../../types/models";
import AudioInputNode from "./AudioInputNode";
import AudioOutputNode from "./AudioOutputNode";
import CrazyEdge from "./CrazyEdge";
import MidiInputNode from "./MidiInputNode";
import MidiOutputNode from "./MidiOutputNode";
import PluginNode from "./PluginNode";

const serializer = new Serializer();

export const NodeEnumStrings = {
  UNIMPLEMENTED: 0,
  Plugin: 1,
  InputAudio: 2,
  OutputAudio: 3,
  InputMidi: 4,
  OutputMidi: 5,
  Graph: 6,
  MasterGain: 7,
  Analyser: 8,
} as const;

export const nodeTypes: NodeTypes = {
  Plugin: PluginNode,
  InputAudio: AudioInputNode,
  OutputAudio: AudioOutputNode,
  InputMidi: MidiInputNode,
  OutputMidi: MidiOutputNode,
};

export const edgeTypes: EdgeTypes = {
  custom: CrazyEdge,
};

export const edgeTypeNames = {
  custom: "custom",
} as const;

const DEFAULT_MIDI_POSITION: { input: GraphPosition; output: GraphPosition } = {
  input: { x: 10, y: 500 },
  output: { x: 500, y: 500 },
};

export const getMidiNodes = (positioning = DEFAULT_MIDI_POSITION) => [
  serializer.generateMidiNode(NodeEnums.InputMidi, positioning.input),
  serializer.generateMidiNode(NodeEnums.OutputMidi, positioning.output),
];

const DEFAULT_AUDIO_POSITIONS: { input: GraphPosition; output: GraphPosition } = {
  input: { x: 10, y: 10 },
  output: { x: 500, y: 10 },
};

export const getAudioNodes = (positioning = DEFAULT_AUDIO_POSITIONS) => [
  serializer.generateAudioNode(NodeEnums.InputAudio, positioning.input),
  serializer.generateAudioNode(NodeEnums.OutputAudio, positioning.output),
];

export const generatePluginNode = serializer.generatePluginNode;
export const protoToGraph = serializer.toGraph;
export const generateConnectionProto = serializer.generateConnectionProto;
export const generateNodeProto = serializer.generateNodeProto;
export const graphToProto = serializer.toProto;
export const idFromConnection = serializer.idFromConnection;

export { NodeEnums };
