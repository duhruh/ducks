import type { AudioDevice } from "../types/models";

export const VB_CABLE_DOWNLOAD_URL = "https://vb-audio.com/Cable/";

export interface VbCableDetection {
  installed: boolean;
  cableInput?: AudioDevice;
  cableOutput?: AudioDevice;
}

const CABLE_INPUT_PATTERN = /\bcable\s+input\b/i;
const CABLE_OUTPUT_PATTERN = /\bcable\s+output\b/i;

export function detectVbCableDevices(devices: AudioDevice[]): VbCableDetection {
  const cableInput = devices.find(
    (d) =>
      CABLE_INPUT_PATTERN.test(d.name) &&
      (d.io === "OUTPUT" || !d.io)
  );
  const cableOutput = devices.find(
    (d) =>
      CABLE_OUTPUT_PATTERN.test(d.name) &&
      (d.io === "INPUT" || !d.io)
  );
  return {
    installed: Boolean(cableInput || cableOutput),
    cableInput,
    cableOutput,
  };
}
