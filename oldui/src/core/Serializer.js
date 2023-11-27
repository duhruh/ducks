const INPUT = "input";
const OUTPUT = "output";
const MIDI = "midi";
const AUDIO = "audio";
const SEPERATOR = "-";

const Ports = {
  source: "source",
  target: "target",
};

const CHANNELS = {
  Left: "0",
  Right: "1",
  Midi: "69",
};

const ChannelsNumbers = {
  0: "0",
  1: "1",
};

const NodeEnums = {
  Plugin: "Plugin",
  InputAudio: "InputAudio",
  OutputAudio: "OutputAudio",
  InputMidi: "InputMidi",
  OutputMidi: "OutputMidi",
};

class Serializer {
  ioString = (type) => (type.toLowerCase().includes(INPUT) ? INPUT : OUTPUT);

  getOp = (type) => (type === INPUT ? OUTPUT : INPUT);

  generateMidiNode = (type, position) => ({
    id: [MIDI, this.ioString(type)].join(SEPERATOR),
    type: type,
    data: {
      isLocked: false,
      ports: [
        {
          id: [this.ioString(type), CHANNELS.Midi].join(SEPERATOR),
          isMidi: true,
        },
      ],
    },
    position: position,
    draggable: false,
  });

  generateAudioNode = (type, position) => ({
    id: [AUDIO, this.ioString(type)].join(SEPERATOR),
    type: type,
    data: {
      isLocked: false,
      ports: [
        {
          id: [this.getOp(this.ioString(type)), CHANNELS.Left].join(SEPERATOR),
          isMidi: false,
        },
        {
          id: [this.getOp(this.ioString(type)), CHANNELS.Right].join(SEPERATOR),
          isMidi: false,
        },
      ],
    },
    position: position,
    draggable: false,
  });

  generatePluginNode = (n) => ({
    id: n.id,
    type: NodeEnums.Plugin,
    position: n.position,
    draggable: false,
    data: {
      isLocked: false,
      ports: this.generatePortsForNode(n.instance),
      instance: n.instance,
    },
  });

  generateInputPort = (channel, isMidi) =>
    this.generatePort([INPUT, channel].join(SEPERATOR), isMidi, Ports.target);

  generateOutputPort = (channel, isMidi) =>
    this.generatePort([OUTPUT, channel].join(SEPERATOR), isMidi, Ports.source);

  generatePort = (id, isMidi, type) => ({
    id: id,
    isMidi: isMidi,
    type: type,
  });

  generatePortsForNode = (plugin) => {
    let ports = [];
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

  generateNodeForGraph = (n) => {
    switch (n.type) {
      case NodeEnums.InputAudio:
        return this.generateAudioNode(NodeEnums.InputAudio, n.position);
      case NodeEnums.OutputAudio:
        return this.generateAudioNode(NodeEnums.OutputAudio, n.position);
      case NodeEnums.InputMidi:
        return this.generateMidiNode(NodeEnums.InputMidi, n.position);
      case NodeEnums.OutputMidi:
        return this.generateMidiNode(NodeEnums.OutputMidi, n.position);
      case NodeEnums.Plugin:
        return this.generatePluginNode(n);
      default:
        return;
    }
  };

  idFromConnection = (c) =>
    [c.source, c.sourceHandle, c.target, c.targetHandle].join(SEPERATOR);

  generateNodeConnection = (c) => ({
    id: this.idFromConnection({
      source: c.from.nodeId,
      sourceHandle: ChannelsNumbers[c.from.channel],
      target: c.to.nodeId,
      targetHandle: ChannelsNumbers[c.to.channel],
    }),
    source: c.from.nodeId,
    sourceHandle: [OUTPUT, ChannelsNumbers[c.from.channel]].join(SEPERATOR),
    target: c.to.nodeId,
    targetHandle: [INPUT, ChannelsNumbers[c.to.channel]].join(SEPERATOR),
    type: "custom",
    data: {},
  });

  toGraph = (proto) => {
    let graph = { id: proto.id, nodes: [], connections: [] };

    graph.nodes = proto.nodes.map(this.generateNodeForGraph);
    graph.connections = proto.connections.map(this.generateNodeConnection);

    return graph;
  };

  isConnectionMidi = (connection, graph) => {
    const source = graph.nodes.find((node) => node.id === connection.source);
    const sourcePort = source.data.ports.find(
      (port) => port.id === connection.sourceHandle
    );

    return sourcePort.isMidi;
  };

  getHandleChannel = (handle) =>
    handle.includes(CHANNELS.Left)
      ? parseInt(CHANNELS.Left)
      : parseInt(CHANNELS.Right);

  generateConnectionProto = (c, graph) => ({
    from: {
      nodeId: c.source,
      channel: this.getHandleChannel(c.sourceHandle),
      isMidi: this.isConnectionMidi(c, graph),
    },
    to: {
      nodeId: c.target,
      channel: this.getHandleChannel(c.targetHandle),
      isMidi: this.isConnectionMidi(c, graph),
    },
  });

  generateNodeProto = (n) => ({
    id: n.id,
    type: n.type,
    instance: n.type === NodeEnums.Plugin ? n.data.instance : null,
    position: n.position,
  });

  toProto = (graph) => {
    let proto = { id: graph.id, nodes: [], connections: [] };
    proto.nodes = graph.nodes.map(this.generateNodeProto);
    proto.connections = graph.connections.map((c) =>
      this.generateConnectionProto(c, graph)
    );
    return proto;
  };
}

export { NodeEnums };

export default Serializer;
