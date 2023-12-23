import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";

export const createAndEnable = createAsyncThunk(
  "audio/createEnableStatus",
  async (graph, thunkAPI) => {
    await Promise.all([
      thunkAPI.dispatch(createGraph(graph)),
      thunkAPI.dispatch(enableGraph(graph)),
    ]);
  }
);

export const listGraphs = createAsyncThunk(
  "audio/listGraphsStatus",
  async (_, thunkAPI) => {
    return await thunkAPI.extra.services.audio.ListGraphs();
  }
);

export const createGraph = createAsyncThunk(
  "audio/createGraphStatus",
  async (graph, thunkAPI) => {
    return await thunkAPI.extra.services.audio.CreateGraph({ graph });
  }
);

export const enableGraph = createAsyncThunk(
  "audio/enableGraphStatus",
  async (graph, thunkAPI) => {
    await thunkAPI.extra.services.audio.EnableGraph({
      graph: { id: graph.id },
    });
    return { id: graph.id };
  }
);

export const stopGraph = createAsyncThunk(
  "audio/stopGraphStatus",
  async (_, thunkAPI) => {
    return await thunkAPI.extra.services.audio.StopGraph();
  }
);

interface DashboardState {
  currentlyRunning: string;
  graphs: any;
}
const defaultState: DashboardState = {
  currentlyRunning: "",
  graphs: [{ id: "1", nodes: [], connections: [] }],
};

const dashboardSlice = createSlice({
  name: "audio",
  initialState: defaultState,
  reducers: {
    updateCurrentlyRunningGraph: (state, action) => {
      state.currentlyRunning = action.payload.id;
    },
    updateGraphs: (state, action) => {
      state.graphs = action.payload.graphs;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(listGraphs.fulfilled, (state, action) => {
      state.graphs = action.payload.graphs;
    });
    builder.addCase(stopGraph.fulfilled, (state) => {
      state.currentlyRunning = "";
    });
    builder.addCase(enableGraph.fulfilled, (state, action) => {
      state.currentlyRunning = action.payload.id;
    });
  },
});

export const { updateCurrentlyRunningGraph, updateGraphs } =
  dashboardSlice.actions;

export default dashboardSlice.reducer;
// import {
//   DASHBOARD_SET_CURRENTLY_RUNNING_GRAPH,
//   DASHBOARD_SET_GRAPHS,
// } from "../actions";

// const defaultState = {
//   currentlyRunning: "",
//   graphs: [{ id: "1", nodes: [], connections: [] }],
// };
// const dashboard = (state = defaultState, action) => {
//   switch (action.type) {
//     case DASHBOARD_SET_CURRENTLY_RUNNING_GRAPH:
//       return {
//         ...state,
//         currentlyRunning: action.id,
//       };
//     case DASHBOARD_SET_GRAPHS:
//       return {
//         ...state,
//         graphs: action.graphs,
//       };
//     // case DASHBOARD_UPDATE_GRAPH:
//     //   let graphs = state.graphs;
//     //   const index = graphs.findIndex((graph) => graph.id === action.graph.id);
//     //   graphs[index] = action.graph;
//     //   return {
//     //     ...state,
//     //     graphs,
//     //   };
//     default:
//       return state;
//   }
// };

// export default dashboard;
