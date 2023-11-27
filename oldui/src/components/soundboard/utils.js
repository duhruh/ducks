import { recordKeyCombination } from "react-hotkeys";

export const generateSoundKey = (id) => ["SOUND", id].join("_");

export const recordKeyCombinationWithEvents = (cb) => {
  let keyEvents = [];
  let eventLisener = (e) => {
    keyEvents.push(e);
  };
  window.addEventListener("keydown", eventLisener);
  const stopRecording = recordKeyCombination((recorded) => {
    window.removeEventListener("keydown", eventLisener);
    cb(recorded, keyEvents);
  });

  const cleanUpAll = () => {
    stopRecording();
    window.removeEventListener("keydown", eventLisener);
  };

  return cleanUpAll;
};

export const doesKeyBindingExist = (map, sequence) => {
  for (const k in map) {
    if (map[k].sequence === sequence) {
      return true;
    }
  }
  return false;
};

export const SOUND_STOP_ALL = "SOUND_STOP_ALL";

const AUDIO_OUTPUT = "audiooutput";
const AUDIO_INPUT = "audioinput";
// arg d MediaDeviceInfo
export const outputDeviceFilter = (d) => d.kind === AUDIO_OUTPUT;
export const inputDeviceFilter = (d) => d.kind === AUDIO_INPUT;
