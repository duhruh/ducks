import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import Serializer from "../core/Serializer";
import { deepCopy } from "../core/utils";
import { DEMO_SAVED_GRAPHS } from "../data/demoData";
import type { ThunkExtra } from "../store/types";
import type { AudioGraphProto, EditGraphState } from "../types/models";
import { enterDemoMode, logoutUser } from "./auth";
import { addGraphMessage } from "./graph";

const serializer = new Serializer();

export const createGraph = createAsyncThunk<
  { graph: AudioGraphProto },
  AudioGraphProto,
  { extra: ThunkExtra }
>("dashboard/createGraph", async (graph, thunkAPI) => {
  return thunkAPI.extra.services.audio.CreateGraph({ graph });
});

export const enableGraph = createAsyncThunk<
  { id: string },
  AudioGraphProto,
  { extra: ThunkExtra }
>("dashboard/enableGraph", async (graph, thunkAPI) => {
  await thunkAPI.extra.services.audio.EnableGraph({
    graph: { id: graph.id },
  });
  return { id: graph.id };
});

export const createAndEnable = createAsyncThunk<
  { id: string },
  AudioGraphProto,
  { extra: ThunkExtra }
>("dashboard/createAndEnable", async (graph, thunkAPI) => {
  await thunkAPI.dispatch(createGraph(graph)).unwrap();
  return thunkAPI.dispatch(enableGraph(graph)).unwrap();
});

export const fetchGraphs = createAsyncThunk<
  AudioGraphProto[],
  void,
  { extra: ThunkExtra }
>("dashboard/fetchGraphs", async (_, thunkAPI) => {
  const response = await thunkAPI.extra.services.audio.ListGraphs();
  return response.graphs ?? [];
});

export const stopGraph = createAsyncThunk<void, void, { extra: ThunkExtra }>(
  "dashboard/stopGraph",
  async (_, thunkAPI) => {
    await thunkAPI.extra.services.audio.StopGraph();
  }
);

export const runGraph = createAsyncThunk<
  { id: string },
  EditGraphState,
  { extra: ThunkExtra }
>("dashboard/runGraph", async (editGraph, thunkAPI) => {
  const graph = serializer.toProto(editGraph);
  await thunkAPI.dispatch(createAndEnable(graph)).unwrap();
  thunkAPI.dispatch(setCurrentlyRunningGraph(graph.id));
  thunkAPI.dispatch(
    addGraphMessage({
      severity: "success",
      text: `Playing: ${graph.id}`,
    })
  );
  return { id: graph.id };
});

export interface DashboardState {
  currentlyRunning: string;
  graphs: AudioGraphProto[];
}

const initialState: DashboardState = {
  currentlyRunning: "",
  graphs: [],
};

const dashboardSlice = createSlice({
  name: "dashboard",
  initialState,
  reducers: {
    setCurrentlyRunningGraph: (state, action: PayloadAction<string>) => {
      state.currentlyRunning = action.payload;
    },
    updateGraphs: (state, action: PayloadAction<AudioGraphProto[]>) => {
      state.graphs = action.payload;
    },
    upsertSavedGraph: (state, action: PayloadAction<AudioGraphProto>) => {
      const idx = state.graphs.findIndex((g) => g.id === action.payload.id);
      if (idx >= 0) {
        state.graphs[idx] = action.payload;
      } else {
        state.graphs.push(action.payload);
      }
    },
    deleteSavedGraph: (state, action: PayloadAction<string>) => {
      state.graphs = state.graphs.filter((g) => g.id !== action.payload);
      if (state.currentlyRunning === action.payload) {
        state.currentlyRunning = "";
      }
    },
    updateSavedGraphNodeParameter: (
      state,
      action: PayloadAction<{
        graphId: string;
        nodeId: string;
        paramName: string;
        value: number;
      }>
    ) => {
      const { graphId, nodeId, paramName, value } = action.payload;
      const graph = state.graphs.find((g) => g.id === graphId);
      if (!graph) return;
      const node = graph.nodes?.find((n) => n.id === nodeId);
      if (!node?.instance) return;
      const params = node.instance.parameters ?? [];
      const existing = params.find((p) => p.name === paramName);
      if (existing) {
        existing.value = value;
      } else {
        params.push({ name: paramName, value, defaultValue: value });
        node.instance.parameters = params;
      }
    },
    setDemoGraphs: (state) => {
      state.graphs = deepCopy(DEMO_SAVED_GRAPHS);
      state.currentlyRunning = DEMO_SAVED_GRAPHS[0]?.id ?? "";
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchGraphs.fulfilled, (state, action) => {
        state.graphs = action.payload;
      })
      .addCase(stopGraph.fulfilled, (state) => {
        state.currentlyRunning = "";
      })
      .addCase(enableGraph.fulfilled, (state, action) => {
        state.currentlyRunning = action.payload.id;
      })
      .addCase(enterDemoMode, (state) => {
        state.graphs = deepCopy(DEMO_SAVED_GRAPHS);
        state.currentlyRunning = DEMO_SAVED_GRAPHS[0]?.id ?? "";
      })
      .addCase(logoutUser, (state) => {
        state.currentlyRunning = "";
        state.graphs = [];
      });
  },
});

export const {
  setCurrentlyRunningGraph,
  updateGraphs,
  upsertSavedGraph,
  deleteSavedGraph,
  updateSavedGraphNodeParameter,
  setDemoGraphs,
} = dashboardSlice.actions;

export default dashboardSlice.reducer;
