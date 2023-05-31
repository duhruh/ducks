import {
  DUCKS_SET_AUDIO_DEVICE,
  DUCKS_SET_AUDIO_DEVICES,
  DUCKS_TOGGLE_IS_RUNNING,
  DUCKS_TOGGLE_IS_STARTED,
} from "../actions";

const defaultState = {
  debug: false,
  isStarted: false,
  isRunning: false,
  audioDevices: [],
  // engineRunning: false,
  currentAudioDevice: {
    type: "",
    name: "",
    bufferSize: 0,
    sampleRate: 0,
  },
};
const ducks = (state = defaultState, action) => {
  switch (action.type) {
    case DUCKS_TOGGLE_IS_STARTED:
      return {
        ...state,
        isStarted: action.started,
      };
    case DUCKS_TOGGLE_IS_RUNNING:
      return {
        ...state,
        isRunning: action.running,
      };
    case DUCKS_SET_AUDIO_DEVICE:
      return {
        ...state,
        currentAudioDevice: action.device,
      };
    case DUCKS_SET_AUDIO_DEVICES:
      return {
        ...state,
        audioDevices: action.devices,
      };
    default:
      return state;
  }
};

export default ducks;
