import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import Serializer from "../core/Serializer";
import uuid from "react-uuid";
import { getAudioNodes, getMidiNodes } from "../components/graph/types";
import { deepCopy } from "../core/utils";
import {AlertColor} from "@mui/material";

const serializer = new Serializer();

interface addGraphConnectionOptions {
  editGraph: any;
  connection: any;
  updateAudioServer: boolean;
}
export const addGraphConnection = createAsyncThunk(
  "graph/addGraphConnectionStatus",
  async ({ editGraph, connection, updateAudioServer }: addGraphConnectionOptions, thunkAPI) => {
    if (updateAudioServer) {
      await thunkAPI.extra.services.audio.AddConnection({
        graph: { id: editGraph.id },
        connection: serializer.generateConnectionProto(connection, editGraph),
      });
    }

    return { connection };
  }
);
export const createOwnedGraph = createAsyncThunk(
  "graph/createOwnedGraphStatus",
  async ({ editGraph }, thunkAPI) => {
    let graph = serializer.toProto(editGraph);

    await thunkAPI.extra.services.audio.CreateGraph({ graph });
    thunkAPI.dispatch(
      addGraphMessage({
        severity: "success",
        text: "Graph probably saved.",
      })
    );
  }
);

export const launchPluginEditor = createAsyncThunk(
  "graph/launchPluginEditorStatus",
  async ({ graph, id }, thunkAPI) => {
    const [x, y] = thunkAPI.extra.services.window.getPosition();

    const audioService = thunkAPI.extra.services.audio;
    audioService.registerEditPluginStreams({
      response: audioService.DoneEditPlugin,
    });
    audioService.EditPlugin({
      nodeId: [graph.editGraph.id, id].join("."),
      position: { x, y },
    });
  }
);
export const createAndEnable = createAsyncThunk(
  "graph/createEnableStatus",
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

interface UpdateOwnedGraphOptions {
  editGraph: any;
  ownedGraph: any;
}

export const updateOwnedGraph = createAsyncThunk(
  "graph/updateOwnedGraphStatus",
  async ({ editGraph, ownedGraph }: UpdateOwnedGraphOptions, thunkAPI) => {
    const graph = serializer.toProto(editGraph);
    ownedGraph.graph = graph;
    return await thunkAPI.extra.services.graph.updateGraph(
      { "graph.uuid": ownedGraph.uuid },
      { graph }
    );
  }
);
interface DeleteGraphNodeOptions {
  editGraph: any;
  node: any;
  updateAudioServer: boolean;
}
export const deleteGraphNode = createAsyncThunk(
  "graph/deleteGraphNodeStatus",
  async ({ editGraph, node, updateAudioServer }: DeleteGraphNodeOptions, thunkAPI) => {
    const actions = editGraph.connections
      .filter((c) => c.source === node.id || c.target === node.id)
      .map((c) =>
        thunkAPI.dispatch(
          removeGraphConnection({graph: editGraph, connectionId: c.id, updateAudioServer})
        )
      );

    await Promise.all(actions);

    if (updateAudioServer) {
      await thunkAPI.extra.services.ducks.DeleteNode({
        graph: { id: editGraph.id },
        node: serializer.generateNodeProto(node),
      });
    }

    return { node };
  }
);

export const deleteMidiNodes = createAsyncThunk(
  "graph/createAsyncThunkStatus",
  async ({ editGraph, updateAudioServer }: AddRemoveMidiOptions, thunkAPI) => {
    const nodes = getMidiNodes();

    const actions = nodes.map((node) =>
      thunkAPI.dispatch(deleteGraphNode({editGraph, node, updateAudioServer}))
    );

    return Promise.all(actions);
  }
);

interface AddRemoveMidiOptions {
  editGraph: any;
  updateAudioServer: boolean;
}
export const addMidiNodes = createAsyncThunk(
  "graph/addMidiNodesStatus",
  async ({ editGraph, updateAudioServer }: AddRemoveMidiOptions, thunkAPI) => {
    const nodes = getMidiNodes();
    nodes.map(async (n) => {
      thunkAPI.dispatch(addGraphNode({node: n}));
      if (updateAudioServer) {
        await thunkAPI.extra.services.audio.AddNode({
          graph: { id: editGraph.id },
          node: serializer.generateNodeProto(n),
        });
      }
    });
  }
);

interface RemoveConnectionOptions {
  graph: any;
  connectionId: string;
  updateAudioServer: boolean;
}
export const removeGraphConnection = createAsyncThunk(
  "graph/removeGraphConnectionStatus",
  async ({ graph, connectionId, updateAudioServer }: RemoveConnectionOptions, thunkAPI) => {
    if (updateAudioServer) {
      const con = graph.connections.find((c) => c.id === connectionId);
      await thunkAPI.extra.services.audio.DeleteConnection({
        graph: { id: graph.id },
        connection: serializer.generateConnectionProto(con, graph),
      });
    }
    return { id: connectionId };
  }
);

export const newGraph = createAsyncThunk(
  "graph/newGraphStatus",
  async ({}, thunkAPI) => {
    let editGraph = {
      id: uuid(),
      nodes: getAudioNodes(),
      connections: [],
    };

    let actions = editGraph.nodes.map((n) =>
      thunkAPI.dispatch(addGraphNode(n))
    );
    actions.push(thunkAPI.dispatch(updateGraphId(editGraph.id)));

    await Promise.all(actions);

    let graph = serializer.toProto(editGraph);

    return await thunkAPI.extra.services.graph.createGraph({
      graph: { graph },
    });
  }
);

export const deleteGraph = createAsyncThunk(
  "graph/deleteGraphStatus",
  async ({ graph }, thunkAPI) => {
    await Promise.all([
      thunkAPI.dispatch(deleteEditGraph()),
      thunkAPI.dispatch(deleteOwnedGraph()),
    ]);

    return thunkAPI.extra.services.graph.deleteGraph({
      "graph.uuid": graph.uuid,
    });
  }
);

interface Graph {
  id: string;
  nodes: any;
  connections: any;
}

interface OwnedGraph {
  name: string;
  graph: Graph;
}
interface GraphState {
  messages: Array<Message>;
  editGraph: Graph;
  ownedGraph: OwnedGraph;
}

// enum Severity {
//   INFO = "info"
// }
interface Message {
  text: string;
  severity: AlertColor;
}
const defaultState: GraphState = {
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
};

const emptyState = deepCopy(defaultState);

const graphSlice = createSlice({
  name: "graph",
  initialState: defaultState,
  reducers: {
    addGraphMessage: (state, action) => {
      if (state.messages.some((m) => m.text === action.payload.text)) {
        return;
      }
      state.messages = state.messages.concat(action.payload);
    },
    setEditGraph: (state, action) => {
      state.editGraph = action.payload.graph;
    },
    setOwnedGraphName: (state, action) => {
      state.ownedGraph.name = action.payload.name;
    },
    setOwnedGraph: (state, action) => {
      state.ownedGraph = action.payload.graph;
    },
    dismissGraphMessage: (state, action) => {
      const leftover = state.messages.filter(
        (m) => m.text !== action.payload.text
      );
      state.messages = leftover;
    },
    addGraphNode: (state, action) => {
      state.editGraph.nodes.push(action.payload.node);
    },
    updateGraphId: (state, action) => {
      state.editGraph.id = action.payload.id;
    },
    deleteEditGraph: (state) => {
      state.editGraph = deepCopy(emptyState.editGraph);
    },
    deleteOwnedGraph: (state) => {
      state.ownedGraph = deepCopy(emptyState.ownedGraph);
    },
    toggleGraphNodeLock: (state, action) => {
      state.editGraph.nodes.forEach((n) => {
        if (n.id !== action.payload.nodeId) {
          return;
        }

        n.draggable = action.payload.locked;
      });
    },

    updateGraphNodePosition: (state, action) => {
      state.editGraph.nodes.forEach((n) => {
        if (n.id === action.payload.node.id) {
          n.position = action.payload.position;
        }
      });
    },
  },
  extraReducers: (builder) => {
    builder.addCase(createAndEnable.fulfilled, (state, action) => {
      if (
        state.editGraph.connections.some(
          (c) => c.id === action.payload.connection.id
        )
      ) {
        return;
      }
      state.editGraph.connections = state.editGraph.connections.concat(
        action.payload.connection
      );
    });

    builder.addCase(updateOwnedGraph.fulfilled, (state, action) => {
      state.ownedGraph = action.payload.body.graph;
    });

    builder.addCase(removeGraphConnection.fulfilled, (state, action) => {
      state.editGraph.connections = state.editGraph.connections.filter(
        (c) => c.id !== action.payload.id
      );
    });

    builder.addCase(deleteGraphNode.fulfilled, (state, action) => {
      state.editGraph.nodes = state.editGraph.nodes.filter(
        (node) => node.id !== action.payload.node.id
      );
    });

    builder.addCase(newGraph.fulfilled, (state, action) => {
      state.ownedGraph = action.payload.body.graph;
    });

    builder.addCase(addGraphConnection.fulfilled, (state, action) => {
      if (
        !state.editGraph.connections.some(
          (c) => c.id === action.payload.connection.id
        )
      ) {
        state.editGraph.connections = state.editGraph.connections.concat(
          action.payload.connection
        );
      }
    });

    // builder.addCase(stopGraph.fulfilled, (state) => {
    //   state.currentlyRunning = "";
    // });
    // builder.addCase(enableGraph.fulfilled, (state, action) => {
    //   state.currentlyRunning = action.payload.id;
    // });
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
} = graphSlice.actions;

export default graphSlice.reducer;
