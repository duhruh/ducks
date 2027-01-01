import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { deepCopy } from "../core/utils";
import { DEMO_COMMUNITY_GRAPHS } from "../data/demoData";
import type { ThunkExtra } from "../store/types";
import type { OwnedGraph } from "../types/models";
import { enterDemoMode, logoutUser } from "./auth";

export const listSearchGraphs = createAsyncThunk<
  OwnedGraph[],
  number | undefined,
  { extra: ThunkExtra }
>("search/listGraphs", async (page = 0, thunkAPI) => {
  const response = await thunkAPI.extra.services.graph.listGraphs({ page });
  return response.graphs ?? [];
});

export const favoriteSearchGraph = createAsyncThunk<
  OwnedGraph,
  string,
  { extra: ThunkExtra }
>("search/favoriteGraph", async (uuid, thunkAPI) => {
  const response = await thunkAPI.extra.services.graph.favoriteGraph(uuid);
  return response.graph;
});

export const fetchFavoriteGraphs = createAsyncThunk<
  string[],
  void,
  { extra: ThunkExtra }
>("search/fetchFavoriteGraphs", async (_, thunkAPI) => {
  const response = await thunkAPI.extra.services.graph.listFavoriteGraphs();
  return (response.graphs ?? [])
    .map((g) => g.uuid)
    .filter((id): id is string => Boolean(id));
});

export const toggleFavoriteSearchGraph = createAsyncThunk<
  { uuid: string; favorited: boolean },
  string,
  { extra: ThunkExtra; state: { search: SearchState } }
>("search/toggleFavoriteGraph", async (uuid, thunkAPI) => {
  const isAlreadyFav = thunkAPI.getState().search.favoriteUuids.includes(uuid);
  if (isAlreadyFav) {
    await thunkAPI.extra.services.graph.unfavoriteGraph(uuid);
    return { uuid, favorited: false };
  }
  await thunkAPI.extra.services.graph.favoriteGraph(uuid);
  return { uuid, favorited: true };
});

export interface SearchState {
  graphs: OwnedGraph[];
  favoriteUuids: string[];
  isLoading: boolean;
  error: string | null;
}

const initialState: SearchState = {
  graphs: [],
  favoriteUuids: [],
  isLoading: false,
  error: null,
};

const searchSlice = createSlice({
  name: "search",
  initialState,
  reducers: {
    setSearchLoading: (state, action: PayloadAction<boolean>) => {
      state.isLoading = action.payload;
    },
    setSearchGraphs: (state, action: PayloadAction<OwnedGraph[]>) => {
      state.graphs = action.payload;
      state.isLoading = false;
    },
    toggleFavoriteUuid: (state, action: PayloadAction<string>) => {
      const id = action.payload;
      if (state.favoriteUuids.includes(id)) {
        state.favoriteUuids = state.favoriteUuids.filter((u) => u !== id);
      } else {
        state.favoriteUuids.push(id);
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(listSearchGraphs.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(listSearchGraphs.fulfilled, (state, action) => {
        state.graphs = action.payload;
        state.isLoading = false;
      })
      .addCase(listSearchGraphs.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.error.message ?? "Failed to load graphs";
      })
      .addCase(favoriteSearchGraph.fulfilled, (state, action) => {
        const uuid = action.payload?.uuid;
        if (uuid && !state.favoriteUuids.includes(uuid)) {
          state.favoriteUuids.push(uuid);
        }
      })
      .addCase(fetchFavoriteGraphs.fulfilled, (state, action) => {
        state.favoriteUuids = action.payload;
      })
      .addCase(toggleFavoriteSearchGraph.fulfilled, (state, action) => {
        const { uuid, favorited } = action.payload;
        if (favorited) {
          if (!state.favoriteUuids.includes(uuid)) {
            state.favoriteUuids.push(uuid);
          }
        } else {
          state.favoriteUuids = state.favoriteUuids.filter((id) => id !== uuid);
        }
      })
      .addCase(enterDemoMode, (state) => {
        state.graphs = deepCopy(DEMO_COMMUNITY_GRAPHS);
        state.favoriteUuids = [
          DEMO_COMMUNITY_GRAPHS[0]?.uuid ?? "",
          DEMO_COMMUNITY_GRAPHS[2]?.uuid ?? "",
        ].filter(Boolean);
        state.isLoading = false;
        state.error = null;
      })
      .addCase(logoutUser, (state) => {
        state.graphs = [];
        state.favoriteUuids = [];
        state.isLoading = false;
        state.error = null;
      });
  },
});

export const { setSearchLoading, setSearchGraphs, toggleFavoriteUuid } =
  searchSlice.actions;

export default searchSlice.reducer;
