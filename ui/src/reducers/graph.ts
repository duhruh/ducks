import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import {
  getAudioNodes,
  getMidiNodes,
  idFromConnection,
  protoToGraph,
} from "../components/graph/types";
import Serializer from "../core/Serializer";
import { deepCopy, generateId } from "../core/utils";
import { DEMO_SAVED_GRAPHS } from "../data/demoData";
import type { ThunkExtra } from "../store/types";
import type {
  EditGraphState,
  FlowGraphEdge,
  FlowGraphNode,
  GraphMessage,
  GraphPosition,
  OwnedGraph,
} from "../types/models";
import { enterDemoMode, logoutUser } from "./auth";

const serializer = new Serializer();

export interface AddGraphConnectionOptions {
  editGraph: EditGraphState;
  connection: FlowGraphEdge;
  updateAudioServer: boolean;
}

export const addGraphConnection = createAsyncThunk<
  { connection: FlowGraphEdge },
  AddGraphConnectionOptions,
  { extra: ThunkExtra }
>(
  "graph/addGraphConnection",
  async ({ editGraph, connection, updateAudioServer }, thunkAPI) => {
    if (updateAudioServer) {
      await thunkAPI.extra.services.audio.AddConnection({
        graph: { id: editGraph.id },
        connection: serializer.generateConnectionProto(connection, editGraph),
      });
    }
    return { connection };
  }
);

export const saveGraphToAudioServer = createAsyncThunk<
  void,
  { editGraph: EditGraphState },
  { extra: ThunkExtra }
>("graph/saveGraphToAudioServer", async ({ editGraph }, thunkAPI) => {
  const graph = serializer.toProto(editGraph);
  await thunkAPI.extra.services.audio.CreateGraph({ graph });
  thunkAPI.dispatch(
    addGraphMessage({
      severity: "success",
      text: "Graph saved.",
    })
  );
});

export interface SetPluginParameterOptions {
  editGraphId: string;
  nodeId: string;
  paramName: string;
  value: number;
  updateAudioServer: boolean;
}

export const setPluginParameter = createAsyncThunk<
  void,
  SetPluginParameterOptions,
  { extra: ThunkExtra }
>(
  "graph/setPluginParameter",
  async ({ editGraphId, nodeId, paramName, value, updateAudioServer }, thunkAPI) => {
    thunkAPI.dispatch(updateNodeParameter({ nodeId, paramName, value }));
    if (updateAudioServer) {
      await thunkAPI.extra.services.audio.SetPluginParameter({
        nodeId: `${editGraphId}.${nodeId}`,
        parameter: { name: paramName, value },
      });
    }
  }
);

export const launchPluginEditor = createAsyncThunk<
  void,
  { editGraphId: string; nodeId: string },
  { extra: ThunkExtra }
>("graph/launchPluginEditor", async ({ editGraphId, nodeId }, thunkAPI) => {
  const [x, y] = thunkAPI.extra.services.window.getPosition();
  const audioService = thunkAPI.extra.services.audio;
  audioService.registerEditPluginStreams({
    onData: () => {
      audioService.DoneEditPlugin();
    },
  });
  audioService.EditPlugin({
    nodeId: `${editGraphId}.${nodeId}`,
    position: { x, y },
  });
});

export interface UpdateOwnedGraphOptions {
  editGraph: EditGraphState;
  ownedGraph: OwnedGraph;
}

interface AuthSliceView {
  auth?: {
    isOffline?: boolean;
    token?: string;
  };
}

function shouldSkipBackendSync(getState: () => unknown): boolean {
  const state = getState() as AuthSliceView;
  return Boolean(state?.auth?.isOffline) || !state?.auth?.token;
}

export const updateOwnedGraph = createAsyncThunk<
  OwnedGraph,
  UpdateOwnedGraphOptions,
  { extra: ThunkExtra }
>("graph/updateOwnedGraph", async ({ editGraph, ownedGraph }, thunkAPI) => {
  const graphProto = serializer.toProto(editGraph);
  const nextOwned: OwnedGraph = {
    ...ownedGraph,
    graph: graphProto,
  };
  if (!ownedGraph.uuid || shouldSkipBackendSync(thunkAPI.getState)) {
    return nextOwned;
  }
  const response = await thunkAPI.extra.services.graph.updateGraph(
    ownedGraph.uuid,
    { graph: nextOwned }
  );
  return response.graph;
});

export interface RemoveConnectionOptions {
  graph: EditGraphState;
  connectionId: string;
  updateAudioServer: boolean;
}

export const removeGraphConnection = createAsyncThunk<
  { id: string },
  RemoveConnectionOptions,
  { extra: ThunkExtra }
>(
  "graph/removeGraphConnection",
  async ({ graph, connectionId, updateAudioServer }, thunkAPI) => {
    if (updateAudioServer) {
      const con = graph.connections.find((c) => c.id === connectionId);
      if (con) {
        await thunkAPI.extra.services.audio.DeleteConnection({
          graph: { id: graph.id },
          connection: serializer.generateConnectionProto(con, graph),
        });
      }
    }
    return { id: connectionId };
  }
);

export interface DeleteGraphNodeOptions {
  editGraph: EditGraphState;
  node: Pick<FlowGraphNode, "id"> & Partial<FlowGraphNode>;
  updateAudioServer: boolean;
}

export const deleteGraphNode = createAsyncThunk<
  { nodeId: string },
  DeleteGraphNodeOptions,
  { extra: ThunkExtra }
>(
  "graph/deleteGraphNode",
  async ({ editGraph, node, updateAudioServer }, thunkAPI) => {
    const connectionDeletions = editGraph.connections
      .filter((c) => c.source === node.id || c.target === node.id)
      .map((c) =>
        thunkAPI
          .dispatch(
            removeGraphConnection({
              graph: editGraph,
              connectionId: c.id,
              updateAudioServer,
            })
          )
          .unwrap()
      );

    await Promise.all(connectionDeletions);

    if (updateAudioServer) {
      const fullNode = editGraph.nodes.find((n) => n.id === node.id);
      if (fullNode) {
        await thunkAPI.extra.services.audio.DeleteNode({
          graph: { id: editGraph.id },
          node: serializer.generateNodeProto(fullNode),
        });
      }
    }

    return { nodeId: node.id };
  }
);

export interface AddRemoveMidiOptions {
  editGraph: EditGraphState;
  updateAudioServer: boolean;
}

export const deleteMidiNodes = createAsyncThunk<
  void,
  AddRemoveMidiOptions,
  { extra: ThunkExtra }
>("graph/deleteMidiNodes", async ({ editGraph, updateAudioServer }, thunkAPI) => {
  const nodes = getMidiNodes();
  await Promise.all(
    nodes.map((node) =>
      thunkAPI
        .dispatch(deleteGraphNode({ editGraph, node, updateAudioServer }))
        .unwrap()
    )
  );
});

export const addMidiNodes = createAsyncThunk<
  void,
  AddRemoveMidiOptions,
  { extra: ThunkExtra }
>("graph/addMidiNodes", async ({ editGraph, updateAudioServer }, thunkAPI) => {
  const nodes = getMidiNodes();
  await Promise.all(
    nodes.map(async (node) => {
      thunkAPI.dispatch(addGraphNode(node));
      if (updateAudioServer) {
        await thunkAPI.extra.services.audio.AddNode({
          graph: { id: editGraph.id },
          node: serializer.generateNodeProto(node),
        });
      }
    })
  );
});

export const newGraph = createAsyncThunk<
  OwnedGraph | null,
  void,
  { extra: ThunkExtra }
>("graph/newGraph", async (_, thunkAPI) => {
  const editGraph: EditGraphState = {
    id: generateId(),
    nodes: getAudioNodes(),
    connections: [],
  };

  thunkAPI.dispatch(setEditGraph(editGraph));

  const graphProto = serializer.toProto(editGraph);
  if (shouldSkipBackendSync(thunkAPI.getState)) {
    return {
      name: "",
      graph: graphProto,
    };
  }
  try {
    const response = await thunkAPI.extra.services.graph.createGraph({
      graph: { graph: graphProto, name: "" },
    });
    return response.graph;
  } catch {
    return {
      name: "",
      graph: graphProto,
    };
  }
});

export const deleteGraph = createAsyncThunk<
  void,
  { ownedGraph: OwnedGraph },
  { extra: ThunkExtra }
>("graph/deleteGraph", async ({ ownedGraph }, thunkAPI) => {
  thunkAPI.dispatch(deleteEditGraph());
  thunkAPI.dispatch(deleteOwnedGraph());

  if (ownedGraph.uuid && !shouldSkipBackendSync(thunkAPI.getState)) {
    await thunkAPI.extra.services.graph.deleteGraph(ownedGraph.uuid);
  }
});

export const MAX_HISTORY_ENTRIES = 40;

export interface GraphHistoryState {
  past: EditGraphState[];
  future: EditGraphState[];
}

export interface AbCompareState {
  activeSlot: "A" | "B";
  slotA: EditGraphState | null;
  slotB: EditGraphState | null;
}

export interface GraphState {
  messages: GraphMessage[];
  editGraph: EditGraphState;
  ownedGraph: OwnedGraph;
  history: GraphHistoryState;
  abCompare?: AbCompareState;
}

const createEmptyAbCompare = (): AbCompareState => ({
  activeSlot: "A",
  slotA: null,
  slotB: null,
});

const createEmptyHistory = (): GraphHistoryState => ({
  past: [],
  future: [],
});

const ensureHistory = (state: GraphState): GraphHistoryState => {
  if (
    !state.history ||
    !Array.isArray(state.history.past) ||
    !Array.isArray(state.history.future)
  ) {
    state.history = createEmptyHistory();
  }
  return state.history;
};

const pushHistorySnapshot = (state: GraphState): void => {
  const history = ensureHistory(state);
  history.past.push(deepCopy(state.editGraph));
  if (history.past.length > MAX_HISTORY_ENTRIES) {
    history.past.splice(0, history.past.length - MAX_HISTORY_ENTRIES);
  }
  history.future = [];
};

const isPortHandleMidi = (
  node: FlowGraphNode | undefined,
  handle?: string | null
): boolean => {
  if (!handle) {
    return false;
  }
  const port = node?.data.ports.find((p) => p.id === handle);
  if (port) {
    return port.isMidi;
  }
  return handle.toLowerCase().includes("midi") || handle.includes("69");
};

const extractPortChannel = (handle?: string | null): number | null => {
  if (!handle) {
    return null;
  }
  const match = /(\d+)$/.exec(handle);
  return match ? parseInt(match[1], 10) : null;
};

const initialState: GraphState = {
  messages: [],
  editGraph: {
    id: "",
    nodes: [],
    connections: [],
  },
  ownedGraph: {
    name: "",
    graph: {
      id: "",
      nodes: [],
      connections: [],
    },
  },
  history: createEmptyHistory(),
  abCompare: createEmptyAbCompare(),
};

const emptyState: GraphState = deepCopy(initialState);

const graphSlice = createSlice({
  name: "graph",
  initialState,
  reducers: {
    addGraphMessage: (state, action: PayloadAction<GraphMessage>) => {
      if (state.messages.some((m) => m.text === action.payload.text)) {
        return;
      }
      state.messages.push(action.payload);
    },
    dismissGraphMessage: (state, action: PayloadAction<string>) => {
      state.messages = state.messages.filter((m) => m.text !== action.payload);
    },
    setEditGraph: (state, action: PayloadAction<EditGraphState>) => {
      state.editGraph = action.payload;
      state.history = createEmptyHistory();
      state.abCompare = createEmptyAbCompare();
    },
    setOwnedGraphName: (state, action: PayloadAction<string>) => {
      state.ownedGraph.name = action.payload;
    },
    setOwnedGraph: (state, action: PayloadAction<OwnedGraph>) => {
      state.ownedGraph = action.payload;
    },
    addGraphNode: (state, action: PayloadAction<FlowGraphNode>) => {
      if (!state.editGraph.nodes.some((n) => n.id === action.payload.id)) {
        state.editGraph.nodes.push(action.payload);
      }
    },
    updateGraphId: (state, action: PayloadAction<string>) => {
      state.editGraph.id = action.payload;
    },
    deleteEditGraph: (state) => {
      state.editGraph = deepCopy(emptyState.editGraph);
      state.history = createEmptyHistory();
      state.abCompare = createEmptyAbCompare();
    },
    deleteOwnedGraph: (state) => {
      state.ownedGraph = deepCopy(emptyState.ownedGraph);
    },
    toggleGraphNodeLock: (
      state,
      action: PayloadAction<{ nodeId: string; draggable: boolean }>
    ) => {
      const node = state.editGraph.nodes.find((n) => n.id === action.payload.nodeId);
      if (node && node.draggable !== action.payload.draggable) {
        pushHistorySnapshot(state);
        node.draggable = action.payload.draggable;
        node.data.isLocked = !action.payload.draggable;
      }
    },
    updateGraphNodePosition: (
      state,
      action: PayloadAction<{ nodeId: string; position: GraphPosition }>
    ) => {
      const node = state.editGraph.nodes.find((n) => n.id === action.payload.nodeId);
      if (
        node &&
        (node.position.x !== action.payload.position.x ||
          node.position.y !== action.payload.position.y)
      ) {
        pushHistorySnapshot(state);
        node.position = action.payload.position;
      }
    },
    undoGraph: (state) => {
      const history = ensureHistory(state);
      const previous = history.past.pop();
      if (!previous) {
        return;
      }
      history.future.push(deepCopy(state.editGraph));
      state.editGraph = previous;
    },
    redoGraph: (state) => {
      const history = ensureHistory(state);
      const next = history.future.pop();
      if (!next) {
        return;
      }
      history.past.push(deepCopy(state.editGraph));
      if (history.past.length > MAX_HISTORY_ENTRIES) {
        history.past.splice(0, history.past.length - MAX_HISTORY_ENTRIES);
      }
      state.editGraph = next;
    },
    spliceGraphConnections: (
      state,
      action: PayloadAction<{
        sourceId: string;
        targetId: string;
        newNodeId: string;
      }>
    ) => {
      const { sourceId, targetId, newNodeId } = action.payload;
      const sourceNode = state.editGraph.nodes.find((n) => n.id === sourceId);
      const targetNode = state.editGraph.nodes.find((n) => n.id === targetId);
      const newNode = state.editGraph.nodes.find((n) => n.id === newNodeId);
      if (!newNode) {
        return;
      }

      const matching = state.editGraph.connections
        .filter(
          (c) =>
            c.source === sourceId &&
            c.target === targetId &&
            !isPortHandleMidi(sourceNode, c.sourceHandle) &&
            !isPortHandleMidi(targetNode, c.targetHandle)
        )
        .sort((a, b) => {
          const chA = extractPortChannel(a.sourceHandle) ?? Number.MAX_SAFE_INTEGER;
          const chB = extractPortChannel(b.sourceHandle) ?? Number.MAX_SAFE_INTEGER;
          return chA - chB;
        });

      if (matching.length === 0) {
        return;
      }

      const newInputPorts = newNode.data.ports
        .filter(
          (p) =>
            !p.isMidi &&
            (p.type === "target" || (!p.type && p.id.startsWith("input")))
        )
        .sort((a, b) => {
          const chA = extractPortChannel(a.id) ?? Number.MAX_SAFE_INTEGER;
          const chB = extractPortChannel(b.id) ?? Number.MAX_SAFE_INTEGER;
          return chA - chB;
        });
      const newOutputPorts = newNode.data.ports
        .filter(
          (p) =>
            !p.isMidi &&
            (p.type === "source" || (!p.type && p.id.startsWith("output")))
        )
        .sort((a, b) => {
          const chA = extractPortChannel(a.id) ?? Number.MAX_SAFE_INTEGER;
          const chB = extractPortChannel(b.id) ?? Number.MAX_SAFE_INTEGER;
          return chA - chB;
        });

      if (newInputPorts.length === 0 || newOutputPorts.length === 0) {
        return;
      }

      pushHistorySnapshot(state);

      const removeIds = new Set(matching.map((c) => c.id));
      const remaining = state.editGraph.connections.filter(
        (c) => !removeIds.has(c.id)
      );
      const existingIds = new Set(remaining.map((c) => c.id));

      for (let i = 0; i < matching.length; i += 1) {
        const conn = matching[i];
        const srcChannel = extractPortChannel(conn.sourceHandle);
        const tgtChannel = extractPortChannel(conn.targetHandle);

        const inPort =
          newInputPorts.find((p) => extractPortChannel(p.id) === srcChannel) ??
          newInputPorts[i] ??
          newInputPorts[0];
        const outPort =
          newOutputPorts.find((p) => extractPortChannel(p.id) === tgtChannel) ??
          newOutputPorts.find((p) => extractPortChannel(p.id) === srcChannel) ??
          newOutputPorts[i] ??
          newOutputPorts[0];

        const incomingEdge: FlowGraphEdge = {
          id: idFromConnection({
            source: sourceId,
            sourceHandle: conn.sourceHandle ?? null,
            target: newNodeId,
            targetHandle: inPort.id,
          }),
          source: sourceId,
          sourceHandle: conn.sourceHandle,
          target: newNodeId,
          targetHandle: inPort.id,
          type: "custom",
          data: {},
        };

        const outgoingEdge: FlowGraphEdge = {
          id: idFromConnection({
            source: newNodeId,
            sourceHandle: outPort.id,
            target: targetId,
            targetHandle: conn.targetHandle ?? null,
          }),
          source: newNodeId,
          sourceHandle: outPort.id,
          target: targetId,
          targetHandle: conn.targetHandle,
          type: "custom",
          data: {},
        };

        if (!existingIds.has(incomingEdge.id)) {
          remaining.push(incomingEdge);
          existingIds.add(incomingEdge.id);
        }
        if (!existingIds.has(outgoingEdge.id)) {
          remaining.push(outgoingEdge);
          existingIds.add(outgoingEdge.id);
        }
      }

      state.editGraph.connections = remaining;
    },
    updateNodeParameter: (
      state,
      action: PayloadAction<{ nodeId: string; paramName: string; value: number }>
    ) => {
      const node = state.editGraph.nodes.find((n) => n.id === action.payload.nodeId);
      if (!node || !node.data.instance) {
        return;
      }
      const params = node.data.instance.parameters ?? [];
      const existing = params.find((p) => p.name === action.payload.paramName);
      if (existing) {
        existing.value = action.payload.value;
      } else {
        params.push({ name: action.payload.paramName, value: action.payload.value });
        node.data.instance.parameters = params;
      }
    },
    switchAbSlot: (state, action: PayloadAction<"A" | "B">) => {
      const target = action.payload;
      if (!state.abCompare) {
        state.abCompare = createEmptyAbCompare();
      }
      if (state.abCompare.activeSlot === target) {
        return;
      }
      const currentSnap = deepCopy(state.editGraph);
      if (state.abCompare.activeSlot === "A") {
        state.abCompare.slotA = currentSnap;
        if (!state.abCompare.slotB) {
          state.abCompare.slotB = deepCopy(currentSnap);
        }
        state.editGraph = deepCopy(state.abCompare.slotB);
      } else {
        state.abCompare.slotB = currentSnap;
        if (!state.abCompare.slotA) {
          state.abCompare.slotA = deepCopy(currentSnap);
        }
        state.editGraph = deepCopy(state.abCompare.slotA);
      }
      state.abCompare.activeSlot = target;
    },
    copyActiveAbSlot: (state) => {
      if (!state.abCompare) {
        state.abCompare = createEmptyAbCompare();
      }
      const snap = deepCopy(state.editGraph);
      state.abCompare.slotA = deepCopy(snap);
      state.abCompare.slotB = deepCopy(snap);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(updateOwnedGraph.fulfilled, (state, action) => {
        state.ownedGraph = action.payload;
      })
      .addCase(removeGraphConnection.fulfilled, (state, action) => {
        if (state.editGraph.connections.some((c) => c.id === action.payload.id)) {
          pushHistorySnapshot(state);
          state.editGraph.connections = state.editGraph.connections.filter(
            (c) => c.id !== action.payload.id
          );
        }
      })
      .addCase(deleteGraphNode.fulfilled, (state, action) => {
        if (state.editGraph.nodes.some((node) => node.id === action.payload.nodeId)) {
          pushHistorySnapshot(state);
          state.editGraph.nodes = state.editGraph.nodes.filter(
            (node) => node.id !== action.payload.nodeId
          );
        }
      })
      .addCase(addMidiNodes.pending, (state) => {
        pushHistorySnapshot(state);
      })
      .addCase(deleteMidiNodes.pending, (state) => {
        pushHistorySnapshot(state);
      })
      .addCase(newGraph.fulfilled, (state, action) => {
        if (action.payload) {
          state.ownedGraph = action.payload;
        }
        state.history = createEmptyHistory();
        state.abCompare = createEmptyAbCompare();
      })
      .addCase(addGraphConnection.fulfilled, (state, action) => {
        const incoming = action.payload.connection;
        const alreadyExists = state.editGraph.connections.some(
          (c) =>
            c.id === incoming.id ||
            (c.source === incoming.source &&
              c.sourceHandle === incoming.sourceHandle &&
              c.target === incoming.target &&
              c.targetHandle === incoming.targetHandle)
        );
        if (!alreadyExists) {
          pushHistorySnapshot(state);
          state.editGraph.connections.push(incoming);
        }
      })
      .addCase(enterDemoMode, (state) => {
        const first = DEMO_SAVED_GRAPHS[0];
        if (first) {
          state.editGraph = protoToGraph(first);
          state.ownedGraph = {
            uuid: "demo-owned-001",
            name: first.id,
            owner: "DJ Quack",
            published: true,
            graph: first,
          };
          state.history = createEmptyHistory();
        }
      })
      .addCase(logoutUser, (state) => {
        state.editGraph = deepCopy(emptyState.editGraph);
        state.ownedGraph = deepCopy(emptyState.ownedGraph);
        state.messages = [];
        state.history = createEmptyHistory();
        state.abCompare = createEmptyAbCompare();
      })
      .addMatcher(
        (action) => action.type === "plugins/addPluginNode/pending",
        (state) => {
          pushHistorySnapshot(state);
        }
      )
      .addMatcher(
        (action) => action.type === "plugins/addPluginNode/rejected",
        (state) => {
          const history = ensureHistory(state);
          const last = history.past[history.past.length - 1];
          if (last && JSON.stringify(last) === JSON.stringify(state.editGraph)) {
            history.past.pop();
          }
        }
      );
  },
});

export const {
  setEditGraph,
  setOwnedGraphName,
  setOwnedGraph,
  dismissGraphMessage,
  addGraphMessage,
  addGraphNode,
  updateGraphId,
  deleteEditGraph,
  deleteOwnedGraph,
  toggleGraphNodeLock,
  updateGraphNodePosition,
  updateNodeParameter,
  undoGraph,
  redoGraph,
  spliceGraphConnections,
  switchAbSlot,
  copyActiveAbSlot,
} = graphSlice.actions;

export default graphSlice.reducer;
