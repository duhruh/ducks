import type { VirtualDriverInstallerStatus } from "../types/ducksApi";
import type {
  AudioDevice,
  MixerState,
  SystemDefaultAudioDevices,
  SystemDefaultAudioRole,
  VirtualDriverStatus,
} from "../types/models";

export const VB_CABLE_DOWNLOAD_URL = "https://vb-audio.com/Cable/";

export const VOICEMEETER_INSERT_PATTERN = /voicemeeter.*insert.*asio/i;
export const VOICEMEETER_DEVICE_PATTERN = /voicemeeter/i;
export const DUCKS_VIRTUAL_DEVICE_PATTERN =
  /ducks\s+(microphone|game|chat|media|stream|virtual)/i;

// Matches VB-Audio virtual cables:
//   "CABLE Input (VB-Audio Virtual Cable)" <-> "CABLE Output (VB-Audio Virtual Cable)"
//   "CABLE-A Input (VB-Audio Cable A)"     <-> "CABLE-A Output (VB-Audio Cable A)"
//   "CABLE-B/C/D Input/Output ..."
//   "Hi-Fi Cable Input/Output ..."
const VB_CABLE_ENDPOINT_PATTERN =
  /^((?:hi-fi\s+)?cable(?:-[a-z0-9]+)?)\s+(input|output)\b(.*)$/i;

export interface DucksVacVisibility {
  driverInstalled: boolean;
  canInstall: boolean;
  showDucksVacUi: boolean;
}

export interface VirtualCablePair {
  id: string;
  label: string;
  playbackDeviceName: string;
  playbackDeviceType: string;
  recordingDeviceName: string;
  recordingDeviceType: string;
}

export interface DetectedVirtualAudioSetup {
  ducksVac: DucksVacVisibility;
  cablePairs: VirtualCablePair[];
  voicemeeterInsertDevices: AudioDevice[];
  voicemeeterPlaybackDevices: AudioDevice[];
  voicemeeterRecordingDevices: AudioDevice[];
  hasVoicemeeter: boolean;
  hasAnyVirtualCable: boolean;
  summaryBadges: Array<{
    id: string;
    label: string;
    tone: "success" | "info" | "warning";
  }>;
}

export type SetupTopology =
  | "patchbay-voicemeeter"
  | "patchbay-direct"
  | "mixer-voice-soundboard"
  | "mixer-full-desktop";

export interface WindowsDefaultRecommendation {
  role: SystemDefaultAudioRole;
  label: string;
  shortLabel: string;
  recommendedDevice: string;
  currentDevice: string;
  status: "matched" | "mismatch" | "keep" | "unknown";
  note: string;
}

export function isDucksVacVisible(
  virtualStatus?: VirtualDriverStatus | null,
  installerStatus?: VirtualDriverInstallerStatus | null
): DucksVacVisibility {
  const driverInstalled = Boolean(
    virtualStatus?.driverInstalled || installerStatus?.driverInstalled
  );
  const canInstall = Boolean(
    !driverInstalled &&
      installerStatus?.packageFound &&
      (installerStatus.packageSignature === "microsoft" ||
        installerStatus.testSigningEnabled)
  );
  return {
    driverInstalled,
    canInstall,
    showDucksVacUi: driverInstalled || canInstall,
  };
}

function normalizeCableBaseKey(prefix: string): string {
  return prefix.trim().toLowerCase().replace(/\s+/g, " ");
}

function formatCableLabel(baseKey: string): string {
  if (baseKey === "cable") {
    return "VB-CABLE";
  }
  if (baseKey.startsWith("cable-")) {
    return `CABLE-${baseKey.slice("cable-".length).toUpperCase()}`;
  }
  if (baseKey === "hi-fi cable") {
    return "Hi-Fi Cable";
  }
  return baseKey.toUpperCase();
}

export function isVirtualCableDevice(deviceName: string): boolean {
  if (!deviceName) return false;
  return (
    VB_CABLE_ENDPOINT_PATTERN.test(deviceName.trim()) ||
    /vb-audio/i.test(deviceName)
  );
}

export function isVoicemeeterInsertDevice(deviceName: string): boolean {
  return VOICEMEETER_INSERT_PATTERN.test(deviceName);
}

export function isVoicemeeterDevice(deviceName: string): boolean {
  return VOICEMEETER_DEVICE_PATTERN.test(deviceName);
}

export function getDeviceTag(
  device: Pick<AudioDevice, "type" | "name">
): "Virtual Cable" | "ASIO" | "WASAPI" {
  if (device.type.toUpperCase().includes("ASIO")) {
    return "ASIO";
  }
  if (
    isVirtualCableDevice(device.name) ||
    DUCKS_VIRTUAL_DEVICE_PATTERN.test(device.name) ||
    device.type === "Ducks Virtual"
  ) {
    return "Virtual Cable";
  }
  return "WASAPI";
}

function isSupportedEngineType(type: string): boolean {
  const upper = type.toUpperCase();
  return (
    type === "Windows Audio" ||
    upper.includes("ASIO") ||
    type === "Ducks Virtual"
  );
}

export function getUnifiedInputDevices(devices: AudioDevice[]): AudioDevice[] {
  const preferred = devices.filter(
    (d) => d.io === "INPUT" && isSupportedEngineType(d.type)
  );
  const base = preferred.length > 0 ? preferred : devices.filter((d) => d.io === "INPUT");
  const seen = new Set<string>();
  const out: AudioDevice[] = [];
  for (const d of base) {
    const key = `${d.type}::${d.name}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}

export function getUnifiedOutputDevices(devices: AudioDevice[]): AudioDevice[] {
  const preferred = devices.filter(
    (d) => d.io === "OUTPUT" && isSupportedEngineType(d.type)
  );
  const base = preferred.length > 0 ? preferred : devices.filter((d) => d.io === "OUTPUT");
  const seen = new Set<string>();
  const out: AudioDevice[] = [];
  for (const d of base) {
    const key = `${d.type}::${d.name}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}

export function getWasapiOutputDevices(devices: AudioDevice[]): AudioDevice[] {
  const wasapi = devices.filter(
    (d) => d.io === "OUTPUT" && d.type === "Windows Audio"
  );
  const seen = new Set<string>();
  const out: AudioDevice[] = [];
  for (const d of wasapi) {
    const key = d.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}

export function getWasapiInputDevices(devices: AudioDevice[]): AudioDevice[] {
  const wasapi = devices.filter(
    (d) => d.io === "INPUT" && d.type === "Windows Audio"
  );
  const seen = new Set<string>();
  const out: AudioDevice[] = [];
  for (const d of wasapi) {
    const key = d.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}

export function detectVirtualCablePairs(
  devices: AudioDevice[]
): VirtualCablePair[] {
  const outputs = getWasapiOutputDevices(devices);
  const inputs = getWasapiInputDevices(devices);

  const byKey = new Map<
    string,
    {
      id: string;
      label: string;
      playback?: AudioDevice;
      recording?: AudioDevice;
    }
  >();

  for (const dev of outputs) {
    const match = VB_CABLE_ENDPOINT_PATTERN.exec(dev.name.trim());
    if (!match || match[2].toLowerCase() !== "input") continue;
    const key = normalizeCableBaseKey(match[1]);
    const entry = byKey.get(key) ?? { id: key, label: formatCableLabel(key) };
    entry.playback = dev;
    byKey.set(key, entry);
  }

  for (const dev of inputs) {
    const match = VB_CABLE_ENDPOINT_PATTERN.exec(dev.name.trim());
    if (!match || match[2].toLowerCase() !== "output") continue;
    const key = normalizeCableBaseKey(match[1]);
    const entry = byKey.get(key) ?? { id: key, label: formatCableLabel(key) };
    entry.recording = dev;
    byKey.set(key, entry);
  }

  const pairs: VirtualCablePair[] = [];
  for (const entry of byKey.values()) {
    if (!entry.playback || !entry.recording) continue;
    pairs.push({
      id: entry.id,
      label: entry.label,
      playbackDeviceName: entry.playback.name,
      playbackDeviceType: entry.playback.type,
      recordingDeviceName: entry.recording.name,
      recordingDeviceType: entry.recording.type,
    });
  }

  pairs.sort((a, b) => a.label.localeCompare(b.label));
  return pairs;
}

export function resolveRecordingPartnerForPlayback(
  playbackDeviceName: string,
  devices: AudioDevice[]
): string | null {
  if (!playbackDeviceName) return null;
  const trimmed = playbackDeviceName.trim();

  if (DUCKS_VIRTUAL_DEVICE_PATTERN.test(trimmed)) {
    return trimmed;
  }

  const match = VB_CABLE_ENDPOINT_PATTERN.exec(trimmed);
  if (match && match[2].toLowerCase() === "input") {
    const key = normalizeCableBaseKey(match[1]);
    const pairs = detectVirtualCablePairs(devices);
    const pair = pairs.find((p) => p.id === key);
    if (pair) return pair.recordingDeviceName;
  }

  if (/voicemeeter\s+aux\s+input/i.test(trimmed)) {
    const rec = devices.find(
      (d) => d.io === "INPUT" && /voicemeeter\s+out\s+b2/i.test(d.name)
    );
    return rec?.name ?? "Voicemeeter Out B2";
  }
  if (/voicemeeter\s+input/i.test(trimmed)) {
    const rec = devices.find(
      (d) => d.io === "INPUT" && /voicemeeter\s+out\s+b1/i.test(d.name)
    );
    return rec?.name ?? "Voicemeeter Out B1";
  }

  return null;
}

export function resolvePlaybackPartnerForRecording(
  recordingDeviceName: string,
  devices: AudioDevice[]
): string | null {
  if (!recordingDeviceName) return null;
  const trimmed = recordingDeviceName.trim();

  if (DUCKS_VIRTUAL_DEVICE_PATTERN.test(trimmed)) {
    return trimmed;
  }

  const match = VB_CABLE_ENDPOINT_PATTERN.exec(trimmed);
  if (match && match[2].toLowerCase() === "output") {
    const key = normalizeCableBaseKey(match[1]);
    const pairs = detectVirtualCablePairs(devices);
    const pair = pairs.find((p) => p.id === key);
    if (pair) return pair.playbackDeviceName;
  }

  if (/voicemeeter\s+out\s+b2/i.test(trimmed)) {
    const out = devices.find(
      (d) => d.io === "OUTPUT" && /voicemeeter\s+aux\s+input/i.test(d.name)
    );
    return out?.name ?? "Voicemeeter AUX Input";
  }
  if (/voicemeeter\s+out\s+b1/i.test(trimmed)) {
    const out = devices.find(
      (d) => d.io === "OUTPUT" && /voicemeeter\s+input/i.test(d.name)
    );
    return out?.name ?? "Voicemeeter Input";
  }

  return null;
}

export function detectVirtualAudioSetup(
  devices: AudioDevice[],
  virtualStatus?: VirtualDriverStatus | null,
  installerStatus?: VirtualDriverInstallerStatus | null
): DetectedVirtualAudioSetup {
  const ducksVac = isDucksVacVisible(virtualStatus, installerStatus);
  const cablePairs = detectVirtualCablePairs(devices);

  const voicemeeterInsertDevices = devices.filter(
    (d) =>
      d.type.toUpperCase().includes("ASIO") &&
      VOICEMEETER_INSERT_PATTERN.test(d.name) &&
      d.io === "INPUT"
  );
  if (voicemeeterInsertDevices.length === 0) {
    const fallbackVm = devices.find(
      (d) =>
        d.type.toUpperCase().includes("ASIO") &&
        VOICEMEETER_INSERT_PATTERN.test(d.name)
    );
    if (fallbackVm) {
      voicemeeterInsertDevices.push(fallbackVm);
    }
  }

  const voicemeeterPlaybackDevices = getWasapiOutputDevices(devices).filter((d) =>
    VOICEMEETER_DEVICE_PATTERN.test(d.name)
  );
  const voicemeeterRecordingDevices = getWasapiInputDevices(devices).filter((d) =>
    VOICEMEETER_DEVICE_PATTERN.test(d.name)
  );
  const hasVoicemeeter =
    voicemeeterInsertDevices.length > 0 ||
    voicemeeterPlaybackDevices.length > 0 ||
    voicemeeterRecordingDevices.length > 0;

  const hasAnyVirtualCable = cablePairs.length > 0;

  const summaryBadges: DetectedVirtualAudioSetup["summaryBadges"] = [];
  if (ducksVac.driverInstalled) {
    summaryBadges.push({
      id: "ducks-vac",
      label: "Ducks Virtual Driver Installed",
      tone: "success",
    });
  } else if (ducksVac.canInstall) {
    summaryBadges.push({
      id: "ducks-vac-ready",
      label: "Ducks Virtual Driver Ready",
      tone: "info",
    });
  }

  if (cablePairs.length > 0) {
    const preview =
      cablePairs.length <= 3
        ? cablePairs.map((c) => c.label).join(", ")
        : `${cablePairs[0].label}..${cablePairs[cablePairs.length - 1].label}`;
    summaryBadges.push({
      id: "vb-cables",
      label: `${cablePairs.length} Virtual ${cablePairs.length === 1 ? "Cable" : "Cables"} (${preview})`,
      tone: "success",
    });
  }

  if (voicemeeterInsertDevices.length > 0) {
    summaryBadges.push({
      id: "voicemeeter-insert",
      label: "Voicemeeter Insert ASIO",
      tone: "info",
    });
  } else if (hasVoicemeeter) {
    summaryBadges.push({
      id: "voicemeeter",
      label: "Voicemeeter Detected",
      tone: "info",
    });
  }

  if (!ducksVac.driverInstalled && !hasAnyVirtualCable && !hasVoicemeeter) {
    summaryBadges.push({
      id: "no-virtual-cable",
      label: "No virtual cable detected",
      tone: "warning",
    });
  }

  return {
    ducksVac,
    cablePairs,
    voicemeeterInsertDevices,
    voicemeeterPlaybackDevices,
    voicemeeterRecordingDevices,
    hasVoicemeeter,
    hasAnyVirtualCable,
    summaryBadges,
  };
}

function deviceNamesMatch(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  const al = a.trim().toLowerCase();
  const bl = b.trim().toLowerCase();
  return al === bl || al.includes(bl) || bl.includes(al);
}

export interface RecommendationParams {
  topology: SetupTopology;
  headphonesName?: string;
  desktopPlaybackCableName?: string;
  micCableRecordingName?: string;
  voicemeeterPlaybackName?: string;
  voicemeeterRecordingName?: string;
}

export function buildWindowsDefaultRecommendations(
  params: RecommendationParams,
  systemDefaults?: SystemDefaultAudioDevices | null
): WindowsDefaultRecommendation[] {
  const curPlayback = systemDefaults?.defaultPlayback ?? "";
  const curRecording = systemDefaults?.defaultRecording ?? "";
  const curCommsRecording = systemDefaults?.defaultCommsRecording ?? "";
  const hasLiveDefaults = Boolean(systemDefaults?.supported);

  const evalStatus = (
    recommended: string,
    current: string
  ): WindowsDefaultRecommendation["status"] => {
    if (!recommended) return "keep";
    if (!hasLiveDefaults || !current) return "unknown";
    return deviceNamesMatch(current, recommended) ? "matched" : "mismatch";
  };

  if (params.topology === "patchbay-voicemeeter") {
    const vmPlay = params.voicemeeterPlaybackName || "Voicemeeter Input";
    const vmRec = params.voicemeeterRecordingName || "Voicemeeter Out B1";
    return [
      {
        role: "SYSTEM_DEFAULT_PLAYBACK",
        label: "Default Playback",
        shortLabel: "Playback",
        recommendedDevice: vmPlay,
        currentDevice: curPlayback,
        status: evalStatus(vmPlay, curPlayback),
        note: "Keep Voicemeeter as your Windows playback device.",
      },
      {
        role: "SYSTEM_DEFAULT_RECORDING",
        label: "Default Recording (Mic)",
        shortLabel: "Recording",
        recommendedDevice: vmRec,
        currentDevice: curRecording,
        status: evalStatus(vmRec, curRecording),
        note: "Sends your processed mic from Voicemeeter B1 to Windows apps.",
      },
      {
        role: "SYSTEM_DEFAULT_COMMS_RECORDING",
        label: "Default Comms Mic",
        shortLabel: "Comms Mic",
        recommendedDevice: vmRec,
        currentDevice: curCommsRecording,
        status: evalStatus(vmRec, curCommsRecording),
        note: "Used by Discord, Zoom, and games set to Default.",
      },
    ];
  }

  if (params.topology === "mixer-full-desktop") {
    const deskPlay = params.desktopPlaybackCableName ?? "";
    const micRec = params.micCableRecordingName ?? "";
    return [
      {
        role: "SYSTEM_DEFAULT_PLAYBACK",
        label: "Default Playback",
        shortLabel: "Playback",
        recommendedDevice: deskPlay,
        currentDevice: curPlayback,
        status: evalStatus(deskPlay, curPlayback),
        note: deskPlay
          ? "Routes desktop audio silently into Ducks so you don't hear it twice."
          : "Pick a Desktop Playback virtual cable first.",
      },
      {
        role: "SYSTEM_DEFAULT_RECORDING",
        label: "Default Recording (Mic)",
        shortLabel: "Recording",
        recommendedDevice: micRec,
        currentDevice: curRecording,
        status: evalStatus(micRec, curRecording),
        note: micRec
          ? "Sends your Ducks processed mic & soundboard to Discord, OBS, and games."
          : "Pick a Virtual Mic Cable for Bus B1 first.",
      },
      {
        role: "SYSTEM_DEFAULT_COMMS_RECORDING",
        label: "Default Comms Mic",
        shortLabel: "Comms Mic",
        recommendedDevice: micRec,
        currentDevice: curCommsRecording,
        status: evalStatus(micRec, curCommsRecording),
        note: "Used by Discord, Zoom, and games set to Default.",
      },
    ];
  }

  // "mixer-voice-soundboard" or "patchbay-direct"
  const micRec = params.micCableRecordingName ?? "";
  const keepPlaybackNote = params.headphonesName
    ? `Keep on ${params.headphonesName} (do not switch to a virtual cable).`
    : "Keep on your normal Headphones / Speakers.";
  return [
    {
      role: "SYSTEM_DEFAULT_PLAYBACK",
      label: "Default Playback",
      shortLabel: "Playback",
      recommendedDevice: "",
      currentDevice: curPlayback,
      status: "keep",
      note: keepPlaybackNote,
    },
    {
      role: "SYSTEM_DEFAULT_RECORDING",
      label: "Default Recording (Mic)",
      shortLabel: "Recording",
      recommendedDevice: micRec,
      currentDevice: curRecording,
      status: evalStatus(micRec, curRecording),
      note: micRec
        ? "Sends your processed voice everywhere automatically."
        : "Install a virtual cable (or select one) to send your mic to Discord/Zoom.",
    },
    {
      role: "SYSTEM_DEFAULT_COMMS_RECORDING",
      label: "Default Comms Mic",
      shortLabel: "Comms Mic",
      recommendedDevice: micRec,
      currentDevice: curCommsRecording,
      status: evalStatus(micRec, curCommsRecording),
      note: "Used by Discord, Zoom, and games set to Default.",
    },
  ];
}

export function inferActiveTopology(params: {
  mode: "mixer" | "standalone";
  mixerState?: MixerState;
  currentAudioDevice?: AudioDevice;
  devices: AudioDevice[];
}): {
  topology: SetupTopology;
  micName: string;
  headphonesName: string;
  desktopCablePlaybackName: string;
  desktopCableRecordingName: string;
  micCablePlaybackName: string;
  micCableRecordingName: string;
  includeSoundboard: boolean;
  voicemeeterPlaybackName?: string;
  voicemeeterRecordingName?: string;
} {
  const vmPlayback = getWasapiOutputDevices(params.devices).find((d) =>
    /voicemeeter\s+input/i.test(d.name)
  )?.name;
  const vmRecording = getWasapiInputDevices(params.devices).find((d) =>
    /voicemeeter\s+out\s+b1/i.test(d.name)
  )?.name;

  if (params.mode === "standalone") {
    const inputName =
      params.currentAudioDevice?.inputDeviceName ||
      params.currentAudioDevice?.name ||
      "";
    const outputName =
      params.currentAudioDevice?.outputDeviceName ||
      params.currentAudioDevice?.name ||
      "";
    if (isVoicemeeterInsertDevice(inputName)) {
      return {
        topology: "patchbay-voicemeeter",
        micName: "Your Mic",
        headphonesName: "",
        desktopCablePlaybackName: "",
        desktopCableRecordingName: "",
        micCablePlaybackName: outputName,
        micCableRecordingName: vmRecording || "Voicemeeter Out B1",
        includeSoundboard: false,
        voicemeeterPlaybackName: vmPlayback,
        voicemeeterRecordingName: vmRecording,
      };
    }
    const partnerRec = resolveRecordingPartnerForPlayback(outputName, params.devices);
    return {
      topology: "patchbay-direct",
      micName: inputName,
      headphonesName: "",
      desktopCablePlaybackName: "",
      desktopCableRecordingName: "",
      micCablePlaybackName: outputName,
      micCableRecordingName: partnerRec || "",
      includeSoundboard: false,
    };
  }

  const strips = params.mixerState?.strips ?? [];
  const buses = params.mixerState?.buses ?? [];
  const a1 = buses.find((b) => b.id === "A1")?.deviceName ?? "";
  const b1 = buses.find((b) => b.id === "B1")?.deviceName ?? "";
  const includeSoundboard = strips.some(
    (s) => s.sourceKind === "MIXER_SOURCE_SOUNDBOARD"
  );
  const micStrip =
    strips.find(
      (s) =>
        s.sourceKind === "MIXER_SOURCE_DEVICE" &&
        !isVirtualCableDevice(s.deviceName) &&
        !DUCKS_VIRTUAL_DEVICE_PATTERN.test(s.deviceName)
    ) ?? strips.find((s) => s.sourceKind === "MIXER_SOURCE_DEVICE");
  const desktopStrip = strips.find(
    (s) =>
      s.sourceKind === "MIXER_SOURCE_DEVICE" &&
      (isVirtualCableDevice(s.deviceName) ||
        /desktop/i.test(s.name) ||
        /^ducks\s+game$/i.test(s.deviceName))
  );
  const desktopRec = desktopStrip?.deviceName ?? "";
  const desktopPlay = desktopRec
    ? resolvePlaybackPartnerForRecording(desktopRec, params.devices) ?? ""
    : "";
  const b1Rec = resolveRecordingPartnerForPlayback(b1, params.devices) ?? "";

  return {
    topology: desktopStrip ? "mixer-full-desktop" : "mixer-voice-soundboard",
    micName: micStrip?.deviceName ?? "",
    headphonesName: a1,
    desktopCablePlaybackName: desktopPlay,
    desktopCableRecordingName: desktopRec,
    micCablePlaybackName: b1,
    micCableRecordingName: b1Rec,
    includeSoundboard,
  };
}
