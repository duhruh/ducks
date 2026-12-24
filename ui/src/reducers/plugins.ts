import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import Serializer from "../core/Serializer";
import { generateId } from "../core/utils";
import type { ThunkExtra } from "../store/types";
import type { EditGraphState, GraphPosition, PluginInfo } from "../types/models";
import { DEMO_PLUGINS } from "../data/demoData";
import { enterDemoMode, logoutUser } from "./auth";
import { addGraphNode } from "./graph";

const serializer = new Serializer();

export const listPlugins = createAsyncThunk<
  PluginInfo[],
  { forceRescan?: boolean } | void,
  { extra: ThunkExtra }
>("plugins/listPlugins", async (options, thunkAPI) => {
  const request = options && options.forceRescan ? { forceRescan: true } : {};
  const response = await thunkAPI.extra.services.audio.ListPlugins(request);
  return response.plugins ?? [];
});

export interface AddPluginOptions {
  editGraph: EditGraphState;
  name: string;
  position: GraphPosition;
  updateAudioServer: boolean;
}

export const addPluginNode = createAsyncThunk<
  void,
  AddPluginOptions,
  { extra: ThunkExtra }
>(
  "plugins/addPluginNode",
  async ({ editGraph, name, position, updateAudioServer }, thunkAPI) => {
    const response = await thunkAPI.extra.services.audio.DescribePlugin({ name });
    const plugin = response.plugin;
    thunkAPI.dispatch(updatePlugin(plugin));

    const node = serializer.generatePluginNode({
      id: generateId(),
      instance: plugin,
      position,
    });
    thunkAPI.dispatch(addGraphNode(node));

    if (updateAudioServer) {
      await thunkAPI.extra.services.audio.AddNode({
        graph: { id: editGraph.id },
        node: serializer.generateNodeProto(node),
      });
    }
  }
);

export interface PluginState {
  plugins: PluginInfo[];
  filter: string;
  elevatedSearch: boolean;
}

const initialState: PluginState = {
  plugins: [],
  filter: "",
  elevatedSearch: false,
};

const pluginSlice = createSlice({
  name: "plugins",
  initialState,
  reducers: {
    setPluginFilter: (state, action: PayloadAction<string>) => {
      state.filter = action.payload;
    },
    setElevatedSearch: (state, action: PayloadAction<boolean>) => {
      state.elevatedSearch = action.payload;
    },
    updatePlugin: (state, action: PayloadAction<PluginInfo>) => {
      const index = state.plugins.findIndex((p) => p.name === action.payload.name);
      if (index !== -1) {
        state.plugins[index] = action.payload;
      } else {
        state.plugins.push(action.payload);
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(listPlugins.fulfilled, (state, action) => {
        state.plugins = action.payload;
      })
      .addCase(enterDemoMode, (state) => {
        state.plugins = DEMO_PLUGINS.slice();
      })
      .addCase(logoutUser, (state) => {
        state.plugins = [];
        state.filter = "";
      });
  },
});

export const { setPluginFilter, setElevatedSearch, updatePlugin } =
  pluginSlice.actions;

export default pluginSlice.reducer;
