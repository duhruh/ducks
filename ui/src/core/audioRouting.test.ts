import { describe, expect, it } from "vitest";
import type { AudioDevice } from "../types/models";
import {
  buildWindowsDefaultRecommendations,
  detectVirtualAudioSetup,
  detectVirtualCablePairs,
  getUnifiedInputDevices,
  getUnifiedOutputDevices,
  isDucksVacVisible,
  resolvePlaybackPartnerForRecording,
  resolveRecordingPartnerForPlayback,
} from "./audioRouting";

const SAMPLE_DEVICES: AudioDevice[] = [
  {
    type: "ASIO",
    name: "Focusrite USB ASIO",
    io: "INPUT",
    bufferSize: 128,
    sampleRate: 48000,
  },
  {
    type: "ASIO",
    name: "Focusrite USB ASIO",
    io: "OUTPUT",
    bufferSize: 128,
    sampleRate: 48000,
  },
  {
    type: "Windows Audio",
    name: "CABLE-A Input (VB-Audio Cable A)",
    io: "OUTPUT",
    bufferSize: 480,
    sampleRate: 48000,
  },
  {
    type: "Windows Audio",
    name: "CABLE-A Output (VB-Audio Cable A)",
    io: "INPUT",
    bufferSize: 480,
    sampleRate: 48000,
  },
  {
    type: "Windows Audio",
    name: "CABLE-B Input (VB-Audio Cable B)",
    io: "OUTPUT",
    bufferSize: 480,
    sampleRate: 48000,
  },
  {
    type: "Windows Audio",
    name: "CABLE-B Output (VB-Audio Cable B)",
    io: "INPUT",
    bufferSize: 480,
    sampleRate: 48000,
  },
  {
    type: "Windows Audio",
    name: "CABLE Input (VB-Audio Virtual Cable)",
    io: "OUTPUT",
    bufferSize: 480,
    sampleRate: 48000,
  },
  {
    type: "Windows Audio",
    name: "CABLE Output (VB-Audio Virtual Cable)",
    io: "INPUT",
    bufferSize: 480,
    sampleRate: 48000,
  },
  {
    type: "Windows Audio",
    name: "Headphones (USB DAC)",
    io: "OUTPUT",
    bufferSize: 480,
    sampleRate: 48000,
  },
];

describe("audioRouting", () => {
  it("pairs VB-CABLE and paid CABLE-A/B endpoints bidirectionally", () => {
    const pairs = detectVirtualCablePairs(SAMPLE_DEVICES);
    expect(pairs.map((p) => p.label)).toEqual([
      "CABLE-A",
      "CABLE-B",
      "VB-CABLE",
    ]);

    expect(
      resolveRecordingPartnerForPlayback(
        "CABLE-B Input (VB-Audio Cable B)",
        SAMPLE_DEVICES
      )
    ).toBe("CABLE-B Output (VB-Audio Cable B)");

    expect(
      resolvePlaybackPartnerForRecording(
        "CABLE-A Output (VB-Audio Cable A)",
        SAMPLE_DEVICES
      )
    ).toBe("CABLE-A Input (VB-Audio Cable A)");
  });

  it("exposes unified ASIO + Windows Audio devices together", () => {
    const inputs = getUnifiedInputDevices(SAMPLE_DEVICES);
    const outputs = getUnifiedOutputDevices(SAMPLE_DEVICES);
    expect(inputs.some((d) => d.type === "ASIO")).toBe(true);
    expect(inputs.some((d) => d.name.includes("CABLE-A Output"))).toBe(true);
    expect(outputs.some((d) => d.type === "ASIO")).toBe(true);
    expect(outputs.some((d) => d.name.includes("CABLE-B Input"))).toBe(true);
  });

  it("hides Ducks VAC UI when not installed and not cleanly installable", () => {
    expect(
      isDucksVacVisible(
        { driverInstalled: false, detectedVirtualDevices: [], sharedMemoryPrefix: "" },
        {
          ok: false,
          driverInstalled: false,
          deviceNodePresent: false,
          deviceStatus: 0,
          problemCode: 0,
          testSigningEnabled: false,
          secureBootEnabled: true,
          isElevated: false,
          packageFound: true,
          packageSignature: "test",
          endpoints: [],
        }
      )
    ).toEqual({
      driverInstalled: false,
      canInstall: false,
      showDucksVacUi: false,
    });

    expect(
      isDucksVacVisible(
        { driverInstalled: true, detectedVirtualDevices: ["Ducks Microphone"], sharedMemoryPrefix: "" },
        null
      )
    ).toEqual({
      driverInstalled: true,
      canInstall: false,
      showDucksVacUi: true,
    });

    expect(
      isDucksVacVisible(null, {
        ok: true,
        driverInstalled: false,
        deviceNodePresent: false,
        deviceStatus: 0,
        problemCode: 0,
        testSigningEnabled: false,
        secureBootEnabled: true,
        isElevated: false,
        packageFound: true,
        packageSignature: "microsoft",
        endpoints: [],
      })
    ).toEqual({
      driverInstalled: false,
      canInstall: true,
      showDucksVacUi: true,
    });
  });

  it("builds accurate Windows default device recommendations and status comparisons", () => {
    const recs = buildWindowsDefaultRecommendations(
      {
        topology: "mixer-full-desktop",
        desktopPlaybackCableName: "CABLE-A Input (VB-Audio Cable A)",
        micCableRecordingName: "CABLE-B Output (VB-Audio Cable B)",
      },
      {
        supported: true,
        defaultPlayback: "CABLE-A Input (VB-Audio Cable A)",
        defaultCommsPlayback: "CABLE-A Input (VB-Audio Cable A)",
        defaultRecording: "Blue Yeti",
        defaultCommsRecording: "CABLE-B Output (VB-Audio Cable B)",
      }
    );

    expect(recs[0].status).toBe("matched");
    expect(recs[1].status).toBe("mismatch");
    expect(recs[2].status).toBe("matched");

    const voiceOnly = buildWindowsDefaultRecommendations(
      {
        topology: "mixer-voice-soundboard",
        headphonesName: "Headphones (USB DAC)",
        micCableRecordingName: "CABLE Output (VB-Audio Virtual Cable)",
      },
      {
        supported: true,
        defaultPlayback: "Headphones (USB DAC)",
        defaultCommsPlayback: "Headphones (USB DAC)",
        defaultRecording: "CABLE Output (VB-Audio Virtual Cable)",
        defaultCommsRecording: "CABLE Output (VB-Audio Virtual Cable)",
      }
    );
    expect(voiceOnly[0].status).toBe("keep");
    expect(voiceOnly[1].status).toBe("matched");
    expect(voiceOnly[2].status).toBe("matched");
  });

  it("reports no virtual cable summary badge without mentioning Ducks VAC", () => {
    const setup = detectVirtualAudioSetup([], null, null);
    expect(setup.hasAnyVirtualCable).toBe(false);
    expect(setup.ducksVac.showDucksVacUi).toBe(false);
    expect(setup.summaryBadges.map((b) => b.label).join(" ")).not.toMatch(/ducks/i);
  });
});
