import { describe, expect, it } from "vitest";
import graphReducer, {
  copyActiveAbSlot,
  setEditGraph,
  switchAbSlot,
  updateNodeParameter,
} from "./graph";

describe("graph A/B compare", () => {
  it("clones slot A into slot B on first switch and swaps independent tweaks", () => {
    let state = graphReducer(
      undefined,
      setEditGraph({
        id: "vocal-chain",
        nodes: [
          {
            id: "n1",
            type: "Plugin",
            position: { x: 0, y: 0 },
            data: {
              isLocked: false,
              ports: [],
              instance: {
                name: "Ducks Comp",
                descriptiveName: "Ducks Comp",
                version: "1.0",
                numInputChannels: 2,
                numOutputChannels: 2,
                parameters: [{ name: "Threshold", value: 0.3 }],
              },
            },
          },
        ],
        connections: [],
      })
    );

    expect(state.abCompare?.activeSlot).toBe("A");
    state = graphReducer(state, switchAbSlot("B"));
    expect(state.abCompare?.activeSlot).toBe("B");

    state = graphReducer(
      state,
      updateNodeParameter({ nodeId: "n1", paramName: "Threshold", value: 0.8 })
    );
    expect(state.editGraph.nodes[0].data.instance?.parameters?.[0].value).toBe(0.8);

    state = graphReducer(state, switchAbSlot("A"));
    expect(state.abCompare?.activeSlot).toBe("A");
    expect(state.editGraph.nodes[0].data.instance?.parameters?.[0].value).toBe(0.3);

    // Copy active A over B
    state = graphReducer(state, copyActiveAbSlot());
    state = graphReducer(state, switchAbSlot("B"));
    expect(state.editGraph.nodes[0].data.instance?.parameters?.[0].value).toBe(0.3);
  });
});
