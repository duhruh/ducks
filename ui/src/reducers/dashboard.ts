import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import Serializer from "../core/Serializer";
import { deepCopy } from "../core/utils";
import { DEMO_SAVED_GRAPHS } from "../data/demoData";
import { STARTER_PRESETS } from "../data/starterPresets";
import type { ThunkExtra } from "../store/types";
import type { AudioGraphProto, EditGraphState, OwnedGraph } from "../types/models";
import {
  enterDemoMode,
  logoutUser,
  syncAuthUserProfile,
  type AuthState,
} from "./auth";
import { addGraphMessage } from "./graph";
import { fetchFavoriteGraphs, listSearchGraphs } from "./search";

const serializer = new Serializer();
const BUILTIN_PRESET_IDS = new Set(
  STARTER_PRESETS.map((p) => p.graph.id.trim().toLowerCase())
);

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

export const syncCloudChains = createAsyncThunk<
  { cloudGraphs: OwnedGraph[]; syncedAt: string },
  void,
  { extra: ThunkExtra; state: { auth: AuthState; dashboard: DashboardState } }
>("dashboard/syncCloudChains", async (_, thunkAPI) => {
  const state = thunkAPI.getState();
  const authState = state.auth;
  if (!authState.isLoggedIn || authState.isOffline || authState.isDemo || !authState.token) {
    return { cloudGraphs: state.dashboard.cloudGraphs, syncedAt: new Date().toISOString() };
  }

  let ownerUuid = authState.user.uuid;
  try {
    const syncedProfile = await thunkAPI.extra.services.auth.createUser({
      user: {
        email: authState.email || authState.user.email || "",
        username: authState.user.username || "",
        photoUrl: authState.user.photoURL || "",
      },
    });
    if (syncedProfile?.user?.uuid) {
      ownerUuid = syncedProfile.user.uuid;
      thunkAPI.dispatch(
        syncAuthUserProfile({
          uuid: syncedProfile.user.uuid,
          username: syncedProfile.user.username || authState.user.username,
          photoURL:
            authState.user.photoURL !== undefined
              ? authState.user.photoURL
              : syncedProfile.user.photoURL,
        })
      );
    }
  } catch {
    // Proceed if backend profile already exists or is briefly unavailable.
  }

  const listRes = await thunkAPI.extra.services.graph.listGraphs({
    page: 0,
    ownerUuid,
  });
  const remoteGraphs = [...(listRes.graphs ?? [])];
  const remoteKeys = new Set(
    remoteGraphs.flatMap((g) => [
      (g.graph?.id ?? "").trim().toLowerCase(),
      (g.name ?? "").trim().toLowerCase(),
    ]).filter(Boolean)
  );

  for (const localGraph of state.dashboard.graphs) {
    const localKey = (localGraph.id ?? "").trim().toLowerCase();
    if (!localKey || BUILTIN_PRESET_IDS.has(localKey) || remoteKeys.has(localKey)) {
      continue;
    }
    try {
      const created = await thunkAPI.extra.services.graph.createGraph({
        graph: {
          name: localGraph.id,
          graph: localGraph,
        },
      });
      if (created?.graph) {
        remoteGraphs.push(created.graph);
        remoteKeys.add(localKey);
      }
    } catch {
      // Keep unsynced local chain intact for the next sync retry.
    }
  }

  void thunkAPI.dispatch(fetchFavoriteGraphs());
  return {
    cloudGraphs: remoteGraphs,
    syncedAt: new Date().toISOString(),
  };
});

export const toggleCloudGraphPublished = createAsyncThunk<
  OwnedGraph,
  { uuid?: string; localGraph?: AudioGraphProto; published: boolean },
  { extra: ThunkExtra; state: { dashboard: DashboardState } }
>("dashboard/toggleCloudGraphPublished", async ({ uuid, localGraph, published }, thunkAPI) => {
  const existing = uuid
    ? thunkAPI.getState().dashboard.cloudGraphs.find((g) => g.uuid === uuid)
    : localGraph
    ? thunkAPI.getState().dashboard.cloudGraphs.find(
        (g) =>
          g.graph?.id === localGraph.id || g.name === localGraph.id
      )
    : undefined;

  let updated: OwnedGraph;
  if (existing?.uuid) {
    const res = await thunkAPI.extra.services.graph.updateGraph(existing.uuid, {
      graph: { ...existing, published },
    });
    updated = res.graph;
  } else if (localGraph) {
    const res = await thunkAPI.extra.services.graph.createGraph({
      graph: {
        name: localGraph.id,
        graph: localGraph,
        published,
      },
    });
    updated = res.graph;
  } else if (uuid) {
    const res = await thunkAPI.extra.services.graph.updateGraph(uuid, {
      graph: { uuid, published },
    });
    updated = res.graph;
  } else {
    throw new Error("No graph specified to publish");
  }

  void thunkAPI.dispatch(listSearchGraphs(0));
  return updated;
});

export interface DashboardState {
  currentlyRunning: string;
  graphs: AudioGraphProto[];
  cloudGraphs: OwnedGraph[];
  isSyncingCloud: boolean;
  lastCloudSyncAt: string | null;
  cloudSyncError: string | null;
}

const initialState: DashboardState = {
  currentlyRunning: "",
  graphs: [],
  cloudGraphs: [],
  isSyncingCloud: false,
  lastCloudSyncAt: null,
  cloudSyncError: null,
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
      .addCase(syncCloudChains.pending, (state) => {
        state.isSyncingCloud = true;
        state.cloudSyncError = null;
      })
      .addCase(syncCloudChains.fulfilled, (state, action) => {
        state.isSyncingCloud = false;
        state.cloudGraphs = action.payload.cloudGraphs;
        state.lastCloudSyncAt = action.payload.syncedAt;
        state.cloudSyncError = null;
        for (const owned of action.payload.cloudGraphs) {
          const proto = owned.graph;
          if (!proto?.id) continue;
          const idx = state.graphs.findIndex((g) => g.id === proto.id);
          if (idx >= 0) {
            state.graphs[idx] = proto;
          } else {
            state.graphs.push(proto);
          }
        }
      })
      .addCase(syncCloudChains.rejected, (state, action) => {
        state.isSyncingCloud = false;
        state.cloudSyncError =
          action.error.message ?? "Could not sync cloud chains";
      })
      .addCase(toggleCloudGraphPublished.fulfilled, (state, action) => {
        const updated = action.payload;
        if (!updated?.uuid) return;
        const idx = state.cloudGraphs.findIndex((g) => g.uuid === updated.uuid);
        if (idx >= 0) {
          state.cloudGraphs[idx] = updated;
        } else {
          state.cloudGraphs.unshift(updated);
        }
      })
      .addCase(logoutUser, (state) => {
        state.currentlyRunning = "";
        state.graphs = [];
        state.cloudGraphs = [];
        state.isSyncingCloud = false;
        state.lastCloudSyncAt = null;
        state.cloudSyncError = null;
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
