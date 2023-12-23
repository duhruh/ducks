import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import Serializer from "../core/Serializer";

const serializer = new Serializer();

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
  messages: any;
  editGraph: Graph;
  ownedGraph: OwnedGraph;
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

const graphSlice = createSlice({
  name: "graph",
  initialState: defaultState,
  reducers: {
    setEditGraph: (state, action) => {
        state.editGraph = action.payload.graph;
    }
    // updateCurrentlyRunningGraph: (state, action) => {
    //   state.currentlyRunning = action.payload.id;
    // },
    // updateGraphs: (state, action) => {
    //   state.graphs = action.payload.graphs;
    // },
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
    // builder.addCase(stopGraph.fulfilled, (state) => {
    //   state.currentlyRunning = "";
    // });
    // builder.addCase(enableGraph.fulfilled, (state, action) => {
    //   state.currentlyRunning = action.payload.id;
    // });
  },
});

export const {setEditGraph} = graphSlice.actions;

export default graphSlice.reducer;
