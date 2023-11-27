import {
  SOUNDBOARD_ADD_SOUND,
  SOUNDBOARD_DELETE_KEYMAP,
  SOUNDBOARD_DELETE_SOUND,
  SOUNDBOARD_SET_KEYMAP,
  SOUNDBOARD_SET_PLAYBACK_DEVICE,
  SOUNDBOARD_SET_PLAYBACK_DEVICES,
  SOUNDBOARD_SET_VOLUME,
} from "../actions";
import { deepCopy } from "../core/utils";

const defaultState = {
  sounds: [],
  keyMap: {},
  playbackDevice: "",
  devices: [],
};
const soundboard = (state = defaultState, action) => {
  let { sounds, keyMap, playbackDevice } = state;

  switch (action.type) {
    case SOUNDBOARD_ADD_SOUND:
      sounds.push(action.sound);
      return {
        ...state,
        sounds,
      };
    case SOUNDBOARD_DELETE_SOUND:
      return {
        ...state,
        sounds: sounds.filter((e) => e.uuid !== action.sound.uuid),
      };
    case SOUNDBOARD_SET_KEYMAP:
      keyMap[action.binding.name] = action.binding;
      return {
        ...state,
        keyMap,
      };
    case SOUNDBOARD_DELETE_KEYMAP:
      delete keyMap[action.binding.name];
      return {
        ...state,
        keyMap,
      };
    case SOUNDBOARD_SET_PLAYBACK_DEVICE:
      return {
        ...state,
        playbackDevice: action.playbackDevice,
      };
    case SOUNDBOARD_SET_PLAYBACK_DEVICES:
      let device = playbackDevice;
      if (device === "") {
        device = "default";
      }
      return {
        ...state,
        devices: action.devices,
        playbackDevice: device,
      };
    case SOUNDBOARD_SET_VOLUME:
      // might need to deep copy
      const index = sounds.findIndex((e) => e.uuid === action.sound.uuid);
      if (index < 0) {
        return state;
      }
      let newSounds = deepCopy(sounds);
      newSounds[index].volume = action.volume;
      return {
        ...state,
        sounds: newSounds,
      };
    default:
      return state;
  }
};

export default soundboard;
