import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import Serializer from "../core/Serializer";
import uuid from "react-uuid";
import {addGraphNode} from "./graph";

const serializer = new Serializer();
export const listPlugins = createAsyncThunk(
  "plugins/listPluginsStatus",
  async (_, thunkAPI) => {
    return await thunkAPI.extra.services.ducks.ListPlugins();
  }
);

interface AddPluginOptions {
  editGraph: any;
  name: string;
  position: any;
  updateAudioServer: boolean;
}
export const addPluginNode = createAsyncThunk(
  "plugins/addPluginNodeStatus",
  async ({editGraph, name, position, updateAudioServer}: AddPluginOptions, thunkAPI) => {
    let response = await thunkAPI.extra.services.audio.DescribePlugin({ name });

    await thunkAPI.dispatch(updatePlugin(response.plugin));

    let node = serializer.generatePluginNode({
      id: uuid(),
      instance: response.plugin,
      position,
    });
    node.data.name = response.plugin.name;
    node.draggable = true;

    await thunkAPI.dispatch(addGraphNode(node));

    if (updateAudioServer) {
      await thunkAPI.extra.services.audio.AddNode({
        graph: { id: editGraph.id },
        node: serializer.generateNodeProto(node),
      });
    }
  }
);

interface PluginState {
  plugins: any;
  filter: string;
  elevatedSearch: boolean;
}

// import {
//   PLUGINS_SET_FILTER,
//   PLUGINS_SET_PLUGINS,
//   PLUGINS_TOGGLE_ELEVATED_SEARCH,
//   PLUGINS_UPDATE_PLUGIN,
// } from "../actions";

const defaultState: PluginState = {
  plugins: [],
  filter: "",
  elevatedSearch: false,
};

const pluginSlice = createSlice({
  name: "plugin",
  initialState: defaultState,
  reducers: {
    setPluginFilter: (state, action) => {
      state.filter = action.payload.filter;
    },

    updatePlugin: (state, action) => {
      const index = state.plugins.findIndex(
        (p) => p.name === action.payload.plugin.name
      );
      state.plugins[index] = action.payload.plugin;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(listPlugins.fulfilled, (state, action) => {
      state.plugins = action.payload.plugins;
    });
  },
});

export const {setPluginFilter,updatePlugin } = pluginSlice.actions;

export default pluginSlice.reducer;
// const plugins = (state = defaultState, action) => {
//   let { plugins } = state;
//   switch (action.type) {
//     case PLUGINS_UPDATE_PLUGIN:
//       const index = plugins.findIndex(
//         (plugin) => plugin.name === action.plugin.name
//       );
//       plugins[index] = action.plugin;
//       return {
//         ...state,
//         plugins,
//       };
//     case PLUGINS_TOGGLE_ELEVATED_SEARCH:
//       return {
//         ...state,
//         elevatedSearch: action.elevated,
//       };
//     case PLUGINS_SET_PLUGINS:
//       return {
//         ...state,
//         plugins: action.plugins,
//       };
//     case PLUGINS_SET_FILTER:
//       return {
//         ...state,
//         filter: action.filter,
//       };
//     default:
//       return state;
//   }
// };

// export default plugins;
