import { describe, expect, it } from "vitest";
import { detectVbCableDevices } from "./virtualAudio";

describe("virtualAudio", () => {
  it("detects VB-Cable input and output endpoints", () => {
    const result = detectVbCableDevices([
      {
        type: "Windows Audio",
        name: "Speakers (Realtek)",
        io: "OUTPUT",
        bufferSize: 256,
        sampleRate: 48000,
      },
      {
        type: "Windows Audio",
        name: "CABLE Input (VB-Audio Virtual Cable)",
        io: "OUTPUT",
        bufferSize: 256,
        sampleRate: 48000,
      },
      {
        type: "Windows Audio",
        name: "CABLE Output (VB-Audio Virtual Cable)",
        io: "INPUT",
        bufferSize: 256,
        sampleRate: 48000,
      },
    ]);

    expect(result.installed).toBe(true);
    expect(result.cableInput?.name).toContain("CABLE Input");
    expect(result.cableOutput?.name).toContain("CABLE Output");
  });

  it("reports not installed when VB-Cable devices are absent", () => {
    const result = detectVbCableDevices([
      {
        type: "Windows Audio",
        name: "Headphones",
        io: "OUTPUT",
        bufferSize: 256,
        sampleRate: 48000,
      },
    ]);
    expect(result.installed).toBe(false);
    expect(result.cableInput).toBeUndefined();
    expect(result.cableOutput).toBeUndefined();
  });
});
