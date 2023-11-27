import Serializer, { NodeEnums } from "./Serializer";

describe("Serializer", () => {
  test("converts proto to react-flow", () => {
    let s = new Serializer();

    const proto = {
      id: "abc123",
      nodes: [
        {
          id: "audio-input",
          type: "InputAudio",
          position: { x: 0, y: 0 },
        },
        {
          id: "audio-output",
          type: "OutputAudio",
          position: { x: 1, y: 1 },
        },
      ],
      connections: [
        {
          from: {
            nodeId: "audio-input",
            channel: 0,
          },
          to: {
            nodeId: "audio-output",
            channel: 0,
          },
        },
        {
          from: {
            nodeId: "audio-input",
            channel: 1,
          },
          to: {
            nodeId: "audio-output",
            channel: 1,
          },
        },
      ],
    };

    const expected = {
      connections: [
        {
          data: {},
          id: "audio-input-0-audio-output-0",
          source: "audio-input",
          sourceHandle: "output-0",
          target: "audio-output",
          targetHandle: "input-0",
          type: "custom",
        },
        {
          data: {},
          id: "audio-input-1-audio-output-1",
          source: "audio-input",
          sourceHandle: "output-1",
          target: "audio-output",
          targetHandle: "input-1",
          type: "custom",
        },
      ],
      id: "abc123",
      nodes: [
        {
          data: {
            isLocked: false,
            ports: [
              {
                id: "output-0",
                isMidi: false,
              },
              {
                id: "output-1",
                isMidi: false,
              },
            ],
          },
          draggable: false,
          id: "audio-input",
          position: {
            x: 0,
            y: 0,
          },
          type: "InputAudio",
        },
        {
          data: {
            isLocked: false,
            ports: [
              {
                id: "input-0",
                isMidi: false,
              },
              {
                id: "input-1",
                isMidi: false,
              },
            ],
          },
          draggable: false,
          id: "audio-output",
          position: {
            x: 1,
            y: 1,
          },
          type: "OutputAudio",
        },
      ],
    };
    let graph = s.toGraph(proto);
    expect(graph).toEqual(expected);
  });

  test("converts react-flow elements to a proto", () => {
    let s = new Serializer();

    const graph = {
      connections: [
        {
          data: {},
          id: "audio-input-0-audio-output-0",
          source: "audio-input",
          sourceHandle: "output-0",
          target: "audio-output",
          targetHandle: "input-0",
          type: "custom",
        },
        {
          data: {},
          id: "audio-input-1-audio-output-1",
          source: "audio-input",
          sourceHandle: "output-1",
          target: "audio-output",
          targetHandle: "input-1",
          type: "custom",
        },
      ],
      id: "abc123",
      nodes: [
        {
          data: {
            isLocked: false,
            ports: [
              {
                id: "output-0",
                isMidi: false,
              },
              {
                id: "output-1",
                isMidi: false,
              },
            ],
          },
          draggable: false,
          id: "audio-input",
          position: {
            x: 0,
            y: 0,
          },
          type: "InputAudio",
        },
        {
          data: {
            isLocked: false,
            ports: [
              {
                id: "input-0",
                isMidi: false,
              },
              {
                id: "input-1",
                isMidi: false,
              },
            ],
          },
          draggable: false,
          id: "audio-output",
          position: {
            x: 1,
            y: 1,
          },
          type: "OutputAudio",
        },
      ],
    };

    const expected = {
      id: "abc123",
      nodes: [
        {
          id: "audio-input",
          type: "InputAudio",
          position: { x: 0, y: 0 },
          instance: null,
        },
        {
          id: "audio-output",
          type: "OutputAudio",
          position: { x: 1, y: 1 },
          instance: null,
        },
      ],
      connections: [
        {
          from: {
            nodeId: "audio-input",
            channel: 0,
            isMidi: false,
          },
          to: {
            nodeId: "audio-output",
            channel: 0,
            isMidi: false,
          },
        },
        {
          from: {
            nodeId: "audio-input",
            channel: 1,
            isMidi: false,
          },
          to: {
            nodeId: "audio-output",
            channel: 1,
            isMidi: false,
          },
        },
      ],
    };

    let proto = s.toProto(graph);
    expect(proto).toEqual(expected);
  });

  test("ioString returns input or output", () => {
    let s = new Serializer();
    expect(s.ioString("INPUT-0")).toEqual("input");
    expect(s.ioString("0-INPUT")).toEqual("input");
    expect(s.ioString("input")).toEqual("input");
    expect(s.ioString("OUTPUT-0")).toEqual("output");
    expect(s.ioString("0-OUTPUT")).toEqual("output");
    expect(s.ioString("output")).toEqual("output");
  });

  test("getOp returns the inverse ioString", () => {
    let s = new Serializer();
    expect(s.getOp("input")).toEqual("output");
    expect(s.getOp("output")).toEqual("input");
  });

  test("generateMidiNode returns the react-flow node", () => {
    let s = new Serializer();
    let node = s.generateMidiNode(NodeEnums.OutputMidi, { x: 0, y: 0 });

    let expected = {
      data: {
        isLocked: false,
        ports: [
          {
            id: "output-69",
            isMidi: true,
          },
        ],
      },
      draggable: false,
      id: "midi-output",
      position: {
        x: 0,
        y: 0,
      },
      type: "OutputMidi",
    };
    expect(node).toEqual(expected);
  });

  test("generateAudioNode", () => {
    let s = new Serializer();
    let node = s.generateAudioNode(NodeEnums.OutputAudio, { x: 0, y: 0 });
    let expected = {
      data: {
        isLocked: false,
        ports: [
          {
            id: "input-0",
            isMidi: false,
          },
          {
            id: "input-1",
            isMidi: false,
          },
        ],
      },
      draggable: false,
      id: "audio-output",
      position: {
        x: 0,
        y: 0,
      },
      type: "OutputAudio",
    };
    expect(node).toEqual(expected);
  });

  test("generatePortsForNode", () => {
    let s = new Serializer();
    let ports = s.generatePortsForNode({
      numInputChannels: 2,
      numOutputChannels: 2,
      acceptsMidi: true,
      producesMidi: true,
    });

    let expected = [
      {
        id: "input-0",
        isMidi: false,
        type: "target",
      },
      {
        id: "input-1",
        isMidi: false,
        type: "target",
      },
      {
        id: "output-0",
        isMidi: false,
        type: "source",
      },
      {
        id: "output-1",
        isMidi: false,
        type: "source",
      },
      {
        id: "input-69",
        isMidi: true,
        type: "target",
      },
      {
        id: "output-69",
        isMidi: true,
        type: "source",
      },
    ];
    expect(ports).toEqual(expected);
  });

  test("generateNodeGraph", () => {
    let s = new Serializer();
    let node = s.generateNodeForGraph({
      type: NodeEnums.InputAudio,
      position: { x: 0, y: 0 },
    });

    expect(node).toBeTruthy();

    let no = s.generateNodeForGraph({ type: "nope" });
    expect(no).toBeUndefined();
  });
});
