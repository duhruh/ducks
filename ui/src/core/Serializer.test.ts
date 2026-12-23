import { describe, expect, it } from "vitest";
import Serializer, { NodeEnums } from "./Serializer";

describe("Serializer", () => {
  it("round-trips audio graph proto cleanly", () => {
    const serializer = new Serializer();
    const proto = {
      id: "graph-1",
      nodes: [
        {
          id: "audio-input",
          type: NodeEnums.InputAudio,
          instance: null,
          position: { x: 10, y: 20 },
        },
        {
          id: "audio-output",
          type: NodeEnums.OutputAudio,
          instance: null,
          position: { x: 300, y: 20 },
        },
      ],
      connections: [
        {
          from: { nodeId: "audio-input", channel: 0, isMidi: false },
          to: { nodeId: "audio-output", channel: 0, isMidi: false },
        },
      ],
    };

    const flow = serializer.toGraph(proto);
    expect(flow.nodes).toHaveLength(2);
    expect(flow.connections).toHaveLength(1);

    const back = serializer.toProto(flow);
    expect(back).toEqual(proto);
  });
});
