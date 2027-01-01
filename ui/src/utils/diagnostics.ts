import { detectVbCableDevices } from "../data/virtualAudio";
import type {
  AudioDevice,
  MixerBusConfig,
  MixerStripConfig,
} from "../types/models";

export interface DiagnosticsInput {
  appVersion: string;
  isEngineRunning: boolean;
  audioDevices: AudioDevice[];
  currentAudioDevice: AudioDevice;
  mixerEnabled: boolean;
  strips: MixerStripConfig[];
  buses: MixerBusConfig[];
  midiMappingCount: number;
  hotkeyCount: number;
  pluginNames: string[];
  cloudAccountsEnabled: boolean;
  isCloudSignedIn: boolean;
  cloudChainCount: number;
  favoriteCount: number;
  logs: string[];
}

export interface DiagnosticsBundle {
  generatedAt: string;
  appVersion: string;
  platform: string;
  engine: {
    running: boolean;
    currentDevice: {
      type: string;
      name: string;
      sampleRate: number;
      bufferSize: number;
    };
    deviceCount: number;
    vbCableInstalled: boolean;
  };
  mixer: {
    enabled: boolean;
    stripCount: number;
    busCount: number;
  };
  controls: {
    midiMappings: number;
    hotkeys: number;
  };
  plugins: {
    count: number;
    names: string[];
  };
  cloud: {
    featureEnabled: boolean;
    signedIn: boolean;
    syncedChains: number;
    favorites: number;
  };
  recentLogs: string[];
}

export function buildDiagnosticsBundle(
  input: DiagnosticsInput
): DiagnosticsBundle {
  const vbCable = detectVbCableDevices(input.audioDevices);
  return {
    generatedAt: new Date().toISOString(),
    appVersion: input.appVersion,
    platform:
      typeof navigator !== "undefined" ? navigator.userAgent : "unknown",
    engine: {
      running: input.isEngineRunning,
      currentDevice: {
        type: input.currentAudioDevice.type,
        name:
          input.currentAudioDevice.inputDeviceName ||
          input.currentAudioDevice.name ||
          "",
        sampleRate: input.currentAudioDevice.sampleRate,
        bufferSize: input.currentAudioDevice.bufferSize,
      },
      deviceCount: input.audioDevices.length,
      vbCableInstalled: vbCable.installed,
    },
    mixer: {
      enabled: input.mixerEnabled,
      stripCount: input.strips.length,
      busCount: input.buses.length,
    },
    controls: {
      midiMappings: input.midiMappingCount,
      hotkeys: input.hotkeyCount,
    },
    plugins: {
      count: input.pluginNames.length,
      names: input.pluginNames.slice(0, 50),
    },
    cloud: {
      featureEnabled: input.cloudAccountsEnabled,
      signedIn: input.isCloudSignedIn,
      syncedChains: input.cloudChainCount,
      favorites: input.favoriteCount,
    },
    recentLogs: input.logs.slice(-200),
  };
}

export function downloadDiagnosticsBundle(bundle: DiagnosticsBundle): string {
  const stamp = bundle.generatedAt
    .replace(/[-:]/g, "")
    .replace("T", "-")
    .slice(0, 15);
  const fileName = `ducks-diagnostics-${stamp}.json`;
  const blob = new Blob([JSON.stringify(bundle, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  return fileName;
}
