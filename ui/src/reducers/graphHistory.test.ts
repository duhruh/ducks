import { configureStore } from "@reduxjs/toolkit";
import { describe, expect, it } from "vitest";
import { NodeEnums } from "../components/graph/types";
import type { EditGraphState, FlowGraphNode } from "../types/models";
import graphReducer, {
  MAX_HISTORY_ENTRIES,
  redoGraph,
  setEditGraph,
  spliceGraphConnections,
  toggleGraphNodeLock,
  undoGraph,
  updateGraphNodePosition,
} from "./graph";

const makeStereoAudioIn = (): FlowGraphNode => ({
  id: "audio-input",
  type: NodeEnums.InputAudio,
  position: { x: 0, y: 0 },
  draggable: false,
  data: {
    isLocked: false,
    ports: [
      { id: "output-0", isMidi: false },
      { id: "output-1", isMidi: false },
    ],
  },
});

const makeStereoAudioOut = (): FlowGraphNode => ({
  id: "audio-output",
  type: NodeEnums.OutputAudio,
  position: { x: 600, y: 0 },
  draggable: false,
  data: {
    isLocked: false,
    ports: [
      { id: "input-0", isMidi: false },
      { id: "input-1", isMidi: false },
    ],
  },
});

const makeStereoPluginNode = (id: string): FlowGraphNode => ({
  id,
  type: NodeEnums.Plugin,
  position: { x: 300, y: 0 },
  draggable: true,
  data: {
    isLocked: false,
    name: "Ducks Compressor",
    ports: [
      { id: "input-0", isMidi: false, type: "target" },
      { id: "input-1", isMidi: false, type: "target" },
      { id: "output-0", isMidi: false, type: "source" },
      { id: "output-1", isMidi: false, type: "source" },
      { id: "input-69", isMidi: true, type: "target" },
      { id: "output-69", isMidi: true, type: "source" },
    ],
  },
});

const makeBaseGraph = (): EditGraphState => ({
  id: "graph-1",
  nodes: [makeStereoAudioIn(), makeStereoAudioOut(), makeStereoPluginNode("plug-1")],
  connections: [
    {
      id: "audio-input-output-0-audio-output-input-0",
      source: "audio-input",
      sourceHandle: "output-0",
      target: "audio-output",
      targetHandle: "input-0",
      type: "custom",
      data: {},
    },
    {
      id: "audio-input-output-1-audio-output-input-1",
      source: "audio-input",
      sourceHandle: "output-1",
      target: "audio-output",
      targetHandle: "input-1",
      type: "custom",
      data: {},
    },
  ],
});

const createGraphStore = () => configureStore({ reducer: { graph: graphReducer } });

describe("graph history & spliceGraphConnections", () => {
  it("supports undo/redo push and pop for graph edits", () => {
    const store = createGraphStore();
    store.dispatch(setEditGraph(makeBaseGraph()));

    store.dispatch(
      updateGraphNodePosition({ nodeId: "plug-1", position: { x: 350, y: 40 } })
    );
    store.dispatch(toggleGraphNodeLock({ nodeId: "plug-1", draggable: false }));

    expect(store.getState().graph.history.past).toHaveLength(2);
    expect(store.getState().graph.history.future).toHaveLength(0);
    expect(
      store.getState().graph.editGraph.nodes.find((n) => n.id === "plug-1")?.draggable
    ).toBe(false);

    store.dispatch(undoGraph());
    expect(
      store.getState().graph.editGraph.nodes.find((n) => n.id === "plug-1")?.draggable
    ).toBe(true);
    expect(
      store.getState().graph.editGraph.nodes.find((n) => n.id === "plug-1")?.position
    ).toEqual({ x: 350, y: 40 });
    expect(store.getState().graph.history.future).toHaveLength(1);

    store.dispatch(undoGraph());
    expect(
      store.getState().graph.editGraph.nodes.find((n) => n.id === "plug-1")?.position
    ).toEqual({ x: 300, y: 0 });
    expect(store.getState().graph.history.past).toHaveLength(0);
    expect(store.getState().graph.history.future).toHaveLength(2);

    // No-op when past is empty
    store.dispatch(undoGraph());
    expect(store.getState().graph.history.future).toHaveLength(2);

    store.dispatch(redoGraph());
    expect(
      store.getState().graph.editGraph.nodes.find((n) => n.id === "plug-1")?.position
    ).toEqual({ x: 350, y: 40 });

    store.dispatch(redoGraph());
    expect(
      store.getState().graph.editGraph.nodes.find((n) => n.id === "plug-1")?.draggable
    ).toBe(false);
    expect(store.getState().graph.history.future).toHaveLength(0);
  });

  it("clears future stack on a new edit after undo", () => {
    const store = createGraphStore();
    store.dispatch(setEditGraph(makeBaseGraph()));

    store.dispatch(
      updateGraphNodePosition({ nodeId: "plug-1", position: { x: 100, y: 10 } })
    );
    store.dispatch(
      updateGraphNodePosition({ nodeId: "plug-1", position: { x: 200, y: 20 } })
    );
    store.dispatch(undoGraph());
    expect(store.getState().graph.history.future).toHaveLength(1);

    store.dispatch(
      updateGraphNodePosition({ nodeId: "plug-1", position: { x: 250, y: 25 } })
    );
    expect(store.getState().graph.history.future).toHaveLength(0);
    expect(store.getState().graph.history.past).toHaveLength(2);
  });

  it("caps past history at 40 entries", () => {
    const store = createGraphStore();
    store.dispatch(setEditGraph(makeBaseGraph()));

    for (let i = 1; i <= MAX_HISTORY_ENTRIES + 12; i += 1) {
      store.dispatch(
        updateGraphNodePosition({ nodeId: "plug-1", position: { x: i * 10, y: i } })
      );
    }

    const { past } = store.getState().graph.history;
    expect(past).toHaveLength(MAX_HISTORY_ENTRIES);
    // Oldest kept snapshot should be from right before edit #13 (position x = 120)
    const oldestPlug = past[0].nodes.find((n) => n.id === "plug-1");
    expect(oldestPlug?.position).toEqual({ x: 120, y: 12 });
  });

  it("splices stereo L/R audio connections inline while preserving channel order and skipping MIDI", () => {
    const store = createGraphStore();
    const graphWithMidi = makeBaseGraph();
    graphWithMidi.connections.push({
      id: "audio-input-output-69-audio-output-input-69",
      source: "audio-input",
      sourceHandle: "output-69",
      target: "audio-output",
      targetHandle: "input-69",
      type: "custom",
      data: {},
    });
    store.dispatch(setEditGraph(graphWithMidi));

    store.dispatch(
      spliceGraphConnections({
        sourceId: "audio-input",
        targetId: "audio-output",
        newNodeId: "plug-1",
      })
    );

    const connections = store.getState().graph.editGraph.connections;
    // Direct L/R edges removed, replaced by 4 edges (2 in, 2 out), plus untouched MIDI edge
    expect(connections).toHaveLength(5);

    expect(
      connections.some(
        (c) =>
          c.source === "audio-input" &&
          c.target === "audio-output" &&
          c.sourceHandle === "output-0"
      )
    ).toBe(false);

    expect(
      connections.some(
        (c) =>
          c.source === "audio-input" &&
          c.sourceHandle === "output-0" &&
          c.target === "plug-1" &&
          c.targetHandle === "input-0"
      )
    ).toBe(true);
    expect(
      connections.some(
        (c) =>
          c.source === "plug-1" &&
          c.sourceHandle === "output-0" &&
          c.target === "audio-output" &&
          c.targetHandle === "input-0"
      )
    ).toBe(true);
    expect(
      connections.some(
        (c) =>
          c.source === "audio-input" &&
          c.sourceHandle === "output-1" &&
          c.target === "plug-1" &&
          c.targetHandle === "input-1"
      )
    ).toBe(true);
    expect(
      connections.some(
        (c) =>
          c.source === "plug-1" &&
          c.sourceHandle === "output-1" &&
          c.target === "audio-output" &&
          c.targetHandle === "input-1"
      )
    ).toBe(true);
    // MIDI edge untouched
    expect(
      connections.some(
        (c) =>
          c.source === "audio-input" &&
          c.sourceHandle === "output-69" &&
          c.target === "audio-output" &&
          c.targetHandle === "input-69"
      )
    ).toBe(true);

    // Undo restores the original 3 direct connections
    store.dispatch(undoGraph());
    expect(store.getState().graph.editGraph.connections).toHaveLength(3);
  });

  it("resets history on setEditGraph", () => {
    const store = createGraphStore();
    store.dispatch(setEditGraph(makeBaseGraph()));
    store.dispatch(
      updateGraphNodePosition({ nodeId: "plug-1", position: { x: 400, y: 50 } })
    );
    expect(store.getState().graph.history.past).toHaveLength(1);

    store.dispatch(setEditGraph(makeBaseGraph()));
    expect(store.getState().graph.history.past).toHaveLength(0);
    expect(store.getState().graph.history.future).toHaveLength(0);
  });
});
