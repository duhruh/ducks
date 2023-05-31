import Serializer from "../../core/Serializer";
import AudioInputNode from "./AudioInputNode";
import AudioOutputNode from "./AudioOutputNode";
import CrazyEdge from "./CrazyEdge";
import MidiInputNode from "./MidiInputNode";
import MidiOutputNode from "./MidiOutputNode";
import PluginNode from "./PluginNode";

const serializer = new Serializer();

const NodeEnums = {
  Plugin: "Plugin",
  InputAudio: "InputAudio",
  OutputAudio: "OutputAudio",
  InputMidi: "InputMidi",
  OutputMidi: "OutputMidi",
};

const NodeEnumStrings = {
  UNIMPLEMENTED: 0,
  Plugin: 1,
  InputAudio: 2,
  OutputAudio: 3,
  InputMidi: 4,
  OutputMidi: 5,
  Graph: 6,
  MasterGain: 7,
  Analyser: 8,
};

const nodeTypes = {
  Plugin: PluginNode,
  InputAudio: AudioInputNode,
  OutputAudio: AudioOutputNode,
  InputMidi: MidiInputNode,
  OutputMidi: MidiOutputNode,
};

const edgeTypes = {
  custom: CrazyEdge,
};

const edgeTypeNames = {
  custom: "custom",
};

const DEFAULT_MIDI_POSITION = {
  input: { x: 10, y: 500 },
  output: { x: 500, y: 500 },
};
const getMidiNodes = (positioning = DEFAULT_MIDI_POSITION) => {
  return [
    serializer.generateMidiNode(NodeEnums.InputMidi, positioning.input),
    serializer.generateMidiNode(NodeEnums.OutputMidi, positioning.output),
  ];
};
// okay this is a bit confusing
// so we call the audio our mic comes from
// the Audio Input however the audio input
// only has 2 ports of which both are outputs
// and vica-versa
///------------
///Audio Input      ----------- Audio Output
///        output-0              input-0
///        ouput-1               input-1
const DEFAULT_AUDIO_POSITIONS = {
  input: { x: 10, y: 10 },
  output: { x: 500, y: 10 },
};
const getAudioNodes = (positioning = DEFAULT_AUDIO_POSITIONS) => {
  return [
    serializer.generateAudioNode(NodeEnums.InputAudio, positioning.input),
    serializer.generateAudioNode(NodeEnums.OutputAudio, positioning.output),
  ];
};

const generatePluginNode = serializer.generatePluginNode;

const protoToGraph = serializer.toGraph;

/////////////////////////////////////////////////
/// FROM HERE ON IS TO GO FROM ReactFlow to Proto

const generateConnectionProto = serializer.generateConnectionProto;

const generateNodeProto = serializer.generateNodeProto;

const graphToProto = serializer.toProto;

const idFromConnection = serializer.idFromConnection;

export {
  generateConnectionProto,
  generateNodeProto,
  generatePluginNode,
  protoToGraph,
  graphToProto,
  nodeTypes,
  edgeTypes,
  getMidiNodes,
  getAudioNodes,
  NodeEnums,
  NodeEnumStrings,
  idFromConnection,
  edgeTypeNames,
};
