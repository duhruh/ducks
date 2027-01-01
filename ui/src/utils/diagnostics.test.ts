import { describe, expect, it } from "vitest";
import { buildDiagnosticsBundle } from "./diagnostics";

describe("diagnostics", () => {
  it("builds a sanitized diagnostics bundle with capped logs and VB-Cable detection", () => {
    const logs = Array.from({ length: 250 }, (_, i) => `log-${i}`);
    const bundle = buildDiagnosticsBundle({
      appVersion: "0.10.2",
      isEngineRunning: true,
      audioDevices: [
        {
          type: "Windows Audio",
          name: "CABLE Input (VB-Audio Virtual Cable)",
          io: "OUTPUT",
          bufferSize: 256,
          sampleRate: 48000,
        },
      ],
      currentAudioDevice: {
        type: "Windows Audio",
        name: "Mic",
        bufferSize: 256,
        sampleRate: 48000,
      },
      mixerEnabled: true,
      strips: [],
      buses: [],
      midiMappingCount: 3,
      hotkeyCount: 2,
      pluginNames: ["Ducks Comp", "Ducks EQ"],
      cloudAccountsEnabled: true,
      isCloudSignedIn: true,
      cloudChainCount: 4,
      favoriteCount: 5,
      logs,
    });

    expect(bundle.appVersion).toBe("0.10.2");
    expect(bundle.engine.vbCableInstalled).toBe(true);
    expect(bundle.controls).toEqual({ midiMappings: 3, hotkeys: 2 });
    expect(bundle.cloud).toEqual({
      featureEnabled: true,
      signedIn: true,
      syncedChains: 4,
      favorites: 5,
    });
    expect(bundle.recentLogs).toHaveLength(200);
    expect(bundle.recentLogs[0]).toBe("log-50");
    expect(JSON.stringify(bundle)).not.toContain("@");
  });
});
