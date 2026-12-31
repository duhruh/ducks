import type {
  AudioGraphConnectionProto,
  AudioGraphNodeProto,
  AudioGraphProto,
  EditGraphState,
  FlowGraphEdge,
  FlowGraphNode,
  GraphPosition,
  NodeKind,
  PluginInfo,
  PortInfo,
} from "../types/models";

const INPUT = "input";
const OUTPUT = "output";
const MIDI = "midi";
const AUDIO = "audio";
const SEPARATOR = "-";

const Ports = {
  source: "source" as const,
  target: "target" as const,
};

const CHANNELS = {
  Left: "0",
  Right: "1",
  Midi: "69",
};

const ChannelsNumbers: Record<number, string> = {
  0: "0",
  1: "1",
  69: "69",
};

export const NodeEnums: Record<NodeKind, NodeKind> = {
  Plugin: "Plugin",
  InputAudio: "InputAudio",
  OutputAudio: "OutputAudio",
  InputMidi: "InputMidi",
  OutputMidi: "OutputMidi",
};

class Serializer {
  ioString = (type: string): string =>
    type.toLowerCase().includes(INPUT) ? INPUT : OUTPUT;

  getOp = (type: string): string => (type === INPUT ? OUTPUT : INPUT);

  generateMidiNode = (type: NodeKind, position: GraphPosition): FlowGraphNode => ({
    id: [MIDI, this.ioString(type)].join(SEPARATOR),
    type,
    data: {
      isLocked: false,
      ports: [
        {
          id: [this.ioString(type), CHANNELS.Midi].join(SEPARATOR),
          isMidi: true,
        },
      ],
    },
    position,
    draggable: false,
  });

  generateAudioNode = (type: NodeKind, position: GraphPosition): FlowGraphNode => ({
    id: [AUDIO, this.ioString(type)].join(SEPARATOR),
    type,
    data: {
      isLocked: false,
      ports: [
        {
          id: [this.getOp(this.ioString(type)), CHANNELS.Left].join(SEPARATOR),
          isMidi: false,
        },
        {
          id: [this.getOp(this.ioString(type)), CHANNELS.Right].join(SEPARATOR),
          isMidi: false,
        },
      ],
    },
    position,
    draggable: false,
  });

  generatePluginNode = (n: {
    id: string;
    instance: PluginInfo;
    position: GraphPosition;
  }): FlowGraphNode => ({
    id: n.id,
    type: NodeEnums.Plugin,
    position: n.position,
    draggable: true,
    data: {
      isLocked: false,
      name: n.instance.name,
      ports: this.generatePortsForNode(n.instance),
      instance: n.instance,
    },
  });

  generateInputPort = (channel: string, isMidi: boolean): PortInfo =>
    this.generatePort([INPUT, channel].join(SEPARATOR), isMidi, Ports.target);

  generateOutputPort = (channel: string, isMidi: boolean): PortInfo =>
    this.generatePort([OUTPUT, channel].join(SEPARATOR), isMidi, Ports.source);

  generatePort = (
    id: string,
    isMidi: boolean,
    type: "source" | "target"
  ): PortInfo => ({
    id,
    isMidi,
    type,
  });

  generatePortsForNode = (plugin: PluginInfo): PortInfo[] => {
    const ports: PortInfo[] = [];
    if (plugin.numInputChannels >= 2) {
      ports.push(this.generateInputPort(CHANNELS.Left, false));
      ports.push(this.generateInputPort(CHANNELS.Right, false));
    }
    if (plugin.numOutputChannels >= 2) {
      ports.push(this.generateOutputPort(CHANNELS.Left, false));
      ports.push(this.generateOutputPort(CHANNELS.Right, false));
    }

    if (plugin.acceptsMidi) {
      ports.push(this.generateInputPort(CHANNELS.Midi, true));
    }
    if (plugin.producesMidi) {
      ports.push(this.generateOutputPort(CHANNELS.Midi, true));
    }
    return ports;
  };

  generateNodeForGraph = (n: AudioGraphNodeProto): FlowGraphNode | undefined => {
    const position = n.position ?? n.guiData?.position ?? { x: 0, y: 0 };
    switch (n.type) {
      case NodeEnums.InputAudio:
        return this.generateAudioNode(NodeEnums.InputAudio, position);
      case NodeEnums.OutputAudio:
        return this.generateAudioNode(NodeEnums.OutputAudio, position);
      case NodeEnums.InputMidi:
        return this.generateMidiNode(NodeEnums.InputMidi, position);
      case NodeEnums.OutputMidi:
        return this.generateMidiNode(NodeEnums.OutputMidi, position);
      case NodeEnums.Plugin:
        if (!n.instance) {
          return undefined;
        }
        return this.generatePluginNode({
          id: n.id,
          instance: n.instance,
          position,
        });
      default:
        return undefined;
    }
  };

  idFromConnection = (c: {
    source: string;
    sourceHandle?: string | null;
    target: string;
    targetHandle?: string | null;
  }): string =>
    [c.source, c.sourceHandle ?? "", c.target, c.targetHandle ?? ""].join(SEPARATOR);

  generateNodeConnection = (c: AudioGraphConnectionProto): FlowGraphEdge => {
    const sourceChannel = ChannelsNumbers[c.from.channel] ?? String(c.from.channel);
    const targetChannel = ChannelsNumbers[c.to.channel] ?? String(c.to.channel);
    const sourceHandle = [OUTPUT, sourceChannel].join(SEPARATOR);
    const targetHandle = [INPUT, targetChannel].join(SEPARATOR);
    return {
      id: this.idFromConnection({
        source: c.from.nodeId,
        sourceHandle,
        target: c.to.nodeId,
        targetHandle,
      }),
      source: c.from.nodeId,
      sourceHandle,
      target: c.to.nodeId,
      targetHandle,
      type: "custom",
      data: {},
    };
  };

  toGraph = (proto: AudioGraphProto): EditGraphState => {
    const nodes = (proto.nodes ?? [])
      .map(this.generateNodeForGraph)
      .filter((n): n is FlowGraphNode => n !== undefined);
    const connections = (proto.connections ?? []).map(this.generateNodeConnection);

    return {
      id: proto.id,
      nodes,
      connections,
    };
  };

  isConnectionMidi = (
    connection: { source: string; sourceHandle?: string | null },
    graph: EditGraphState
  ): boolean => {
    const source = graph.nodes.find((node) => node.id === connection.source);
    const sourcePort = source?.data.ports.find(
      (port) => port.id === connection.sourceHandle
    );

    return sourcePort?.isMidi ?? false;
  };

  getHandleChannel = (handle?: string | null): number => {
    if (!handle) {
      return 0;
    }
    if (handle.includes(CHANNELS.Midi)) {
      return parseInt(CHANNELS.Midi, 10);
    }
    return handle.includes(CHANNELS.Left)
      ? parseInt(CHANNELS.Left, 10)
      : parseInt(CHANNELS.Right, 10);
  };

  generateConnectionProto = (
    c: {
      source: string;
      target: string;
      sourceHandle?: string | null;
      targetHandle?: string | null;
    },
    graph: EditGraphState
  ): AudioGraphConnectionProto => {
    const isMidi = this.isConnectionMidi(c, graph);
    return {
      from: {
        nodeId: c.source,
        channel: this.getHandleChannel(c.sourceHandle),
        isMidi,
      },
      to: {
        nodeId: c.target,
        channel: this.getHandleChannel(c.targetHandle),
        isMidi,
      },
    };
  };

  generateNodeProto = (n: FlowGraphNode): AudioGraphNodeProto => ({
    id: n.id,
    type: n.type ?? NodeEnums.Plugin,
    instance: n.type === NodeEnums.Plugin ? (n.data.instance ?? null) : null,
    position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
  });

  toProto = (graph: EditGraphState): AudioGraphProto => ({
    id: graph.id,
    nodes: graph.nodes.map(this.generateNodeProto),
    connections: graph.connections.map((c) =>
      this.generateConnectionProto(c, graph)
    ),
  });
}

export default Serializer;
