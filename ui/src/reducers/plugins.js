import {
  PLUGINS_SET_FILTER,
  PLUGINS_SET_PLUGINS,
  PLUGINS_TOGGLE_ELEVATED_SEARCH,
  PLUGINS_UPDATE_PLUGIN,
} from "../actions";

const defaultState = {
  plugins: [],
  filter: "",
  elevatedSearch: false,
};
const plugins = (state = defaultState, action) => {
  let { plugins } = state;
  switch (action.type) {
    case PLUGINS_UPDATE_PLUGIN:
      const index = plugins.findIndex(
        (plugin) => plugin.name === action.plugin.name
      );
      plugins[index] = action.plugin;
      return {
        ...state,
        plugins,
      };
    case PLUGINS_TOGGLE_ELEVATED_SEARCH:
      return {
        ...state,
        elevatedSearch: action.elevated,
      };
    case PLUGINS_SET_PLUGINS:
      return {
        ...state,
        plugins: action.plugins,
      };
    case PLUGINS_SET_FILTER:
      return {
        ...state,
        filter: action.filter,
      };
    default:
      return state;
  }
};

export default plugins;
