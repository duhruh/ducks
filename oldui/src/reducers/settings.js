import {
  SETTINGING_SET_CONFIG_PATH,
  SETTINGING_SET_ENDPOINT,
  SETTINGING_SET_EXE_PATH,
  SETTINGS_DUCKS_CLEAR_LOGS,
  SETTINGS_DUCKS_LOG_ADDED,
} from "../actions";

const defaultState = {
  ducks: {
    exe: "",
    configPath: "",
    logs: [],
    // endpoint: "",
    endpoints: {},
  },
  auth: {
    refreshBeforeTokenExpire: 60000,
  },
};
const settings = (state = defaultState, action) => {
  let currentDucksSettings = state.ducks;
  switch (action.type) {
    case SETTINGING_SET_EXE_PATH:
      currentDucksSettings.exe = action.exe;
      return {
        ...state,
        ducks: currentDucksSettings,
      };
    case SETTINGING_SET_CONFIG_PATH:
      currentDucksSettings.configPath = action.configPath;
      return {
        ...state,
        ducks: currentDucksSettings,
      };
    case SETTINGING_SET_ENDPOINT:
      currentDucksSettings.endpoints.audio = action.endpoint;
      return {
        ...state,
        ducks: currentDucksSettings,
      };
    case SETTINGS_DUCKS_CLEAR_LOGS:
      currentDucksSettings.logs = [];
      return {
        ...state,
        ducks: currentDucksSettings,
      };
    case SETTINGS_DUCKS_LOG_ADDED:
      currentDucksSettings.logs.push(action.line);
      return {
        ...state,
        ducks: currentDucksSettings,
      };
    default:
      return state;
  }
};

export default settings;
