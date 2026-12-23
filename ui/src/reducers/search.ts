import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { ThunkExtra } from "../store/types";
import type { OwnedGraph } from "../types/models";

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

export interface SearchState {
  graphs: OwnedGraph[];
  isLoading: boolean;
  error: string | null;
}

const initialState: SearchState = {
  graphs: [],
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
      });
  },
});

export const { setSearchLoading, setSearchGraphs } = searchSlice.actions;

export default searchSlice.reducer;
