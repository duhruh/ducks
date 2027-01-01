import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import DownloadRoundedIcon from "@mui/icons-material/DownloadRounded";
import HelpOutlineRoundedIcon from "@mui/icons-material/HelpOutlineRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import RocketLaunchRoundedIcon from "@mui/icons-material/RocketLaunchRounded";
import SyncRoundedIcon from "@mui/icons-material/SyncRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Step,
  StepLabel,
  Stepper,
  Switch,
  Tooltip,
  Typography,
  type SelectChangeEvent,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useCallback, useEffect, useMemo, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import {
  buildWindowsDefaultRecommendations,
  detectVirtualAudioSetup,
  getDeviceTag,
  getUnifiedInputDevices,
  getUnifiedOutputDevices,
  isVirtualCableDevice,
  isVoicemeeterInsertDevice,
  resolveRecordingPartnerForPlayback,
  VB_CABLE_DOWNLOAD_URL,
  type SetupTopology,
} from "../core/audioRouting";
import { STARTER_PRESETS, type StarterPreset } from "../data/starterPresets";
import {
  createAndEnable,
  setCurrentlyRunningGraph,
  upsertSavedGraph,
} from "../reducers/dashboard";
import { setAudioDevice, setAudioDevices } from "../reducers/ducks";
import { hydrateMixerState, setMixerEnabled } from "../reducers/mixer";
import { setAutoStartEngine, setOnboardingCompleted } from "../reducers/settings";
import { services } from "../store";
import {
  selectDucks,
  selectMixer,
  selectSettings,
  useAppDispatch,
} from "../store/hooks";
import { DECK_COLORS } from "../theme";
import type { VirtualDriverInstallerStatus } from "../types/ducksApi";
import type {
  AudioDevice,
  MixerBusConfig,
  MixerStripConfig,
  SystemDefaultAudioDevices,
  VirtualDriverStatus,
} from "../types/models";
import MicCheckCard from "./MicCheckCard";
import SignalFlowDiagram from "./SignalFlowDiagram";
import {
  openExternalUrl,
  openWindowsSoundSettings,
} from "./WindowsAudioRoutingPanel";

const STEPS = ["Setup Mode", "Wire Audio", "Voice Sound", "Go Live"];
const CLEAN_PRESET_ID = "none";
const DUCKS_VIRTUAL_DEVICE_TYPE = "Ducks Virtual";

type WizardMode = "mixer" | "patchbay";

const selectSx = {
  bgcolor: "#102544",
  color: "#f8fafc",
  borderRadius: "8px",
  "& .MuiOutlinedInput-notchedOutline": {
    borderColor: "rgba(147, 197, 253, 0.22)",
  },
  "&:hover .MuiOutlinedInput-notchedOutline": {
    borderColor: "rgba(96, 165, 250, 0.5)",
  },
  "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
    borderColor: "#2979ff",
  },
};

function encodeDeviceOption(type: string, name: string): string {
  if (!name) return "";
  return `${type}::${name}`;
}

function decodeDeviceOption(
  value: string
): { type: string; name: string } | null {
  if (!value) return null;
  const sep = value.indexOf("::");
  if (sep < 0) return null;
  return {
    type: value.slice(0, sep),
    name: value.slice(sep + 2),
  };
}

function DeviceTagChip({ device }: { device: Pick<AudioDevice, "type" | "name"> }) {
  const tag = getDeviceTag(device);
  const colorMap = {
    ASIO: { bg: "rgba(255, 212, 59, 0.16)", text: DECK_COLORS.yellowLight },
    "Virtual Cable": { bg: "rgba(34, 197, 94, 0.16)", text: DECK_COLORS.ledGreen },
    WASAPI: { bg: "rgba(96, 165, 250, 0.16)", text: "#bfdbfe" },
  };
  return (
    <Chip
      size="small"
      label={tag}
      sx={{
        ml: 1,
        height: 18,
        fontSize: "0.6rem",
        fontWeight: 800,
        bgcolor: colorMap[tag].bg,
        color: colorMap[tag].text,
        flexShrink: 0,
      }}
    />
  );
}

export interface OnboardingWizardProps {
  open: boolean;
  onClose: () => void;
}

const OnboardingWizard = ({ open, onClose }: OnboardingWizardProps) => {
  const ducks = useSelector(selectDucks, shallowEqual);
  const mixer = useSelector(selectMixer, shallowEqual);
  const settings = useSelector(selectSettings, shallowEqual);
  const dispatch = useAppDispatch();

  const [activeStep, setActiveStep] = useState(0);
  const [wizardMode, setWizardMode] = useState<WizardMode>("mixer");
  const [modeTouched, setModeTouched] = useState(false);

  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    STARTER_PRESETS[0]?.id ?? "broadcast-voice"
  );
  const [isLoadingDevices, setIsLoadingDevices] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [hasAutoScanned, setHasAutoScanned] = useState(false);

  const [virtualStatus, setVirtualStatus] = useState<VirtualDriverStatus | null>(
    null
  );
  const [installerStatus, setInstallerStatus] =
    useState<VirtualDriverInstallerStatus | null>(null);
  const [systemDefaults, setSystemDefaults] =
    useState<SystemDefaultAudioDevices | null>(null);
  const [defaultsBusy, setDefaultsBusy] = useState(false);
  const [defaultsMessage, setDefaultsMessage] = useState<{
    severity: "success" | "warning";
    text: string;
  } | null>(null);

  // Mixer wiring state
  const [micValue, setMicValue] = useState("");
  const [headphonesValue, setHeadphonesValue] = useState("");
  const [micCableValue, setMicCableValue] = useState("");
  const [routeDesktopAudio, setRouteDesktopAudio] = useState(false);
  const [desktopCableId, setDesktopCableId] = useState("");
  const [includeSoundboard, setIncludeSoundboard] = useState(true);

  // Patchbay wiring state
  const [patchInputValue, setPatchInputValue] = useState("");
  const [patchOutputValue, setPatchOutputValue] = useState("");

  const audioDevices = ducks.audioDevices;
  const setup = useMemo(
    () => detectVirtualAudioSetup(audioDevices, virtualStatus, installerStatus),
    [audioDevices, virtualStatus, installerStatus]
  );

  const unifiedInputs = useMemo(
    () => getUnifiedInputDevices(audioDevices),
    [audioDevices]
  );
  const unifiedOutputs = useMemo(
    () => getUnifiedOutputDevices(audioDevices),
    [audioDevices]
  );

  // Physical mic candidates (exclude virtual cables unless none exist)
  const micCandidates = useMemo(() => {
    const physical = unifiedInputs.filter(
      (d) => !isVirtualCableDevice(d.name) && !isVoicemeeterInsertDevice(d.name)
    );
    return physical.length > 0 ? physical : unifiedInputs;
  }, [unifiedInputs]);

  // Headphone / monitor candidates (exclude virtual cables unless none exist)
  const headphoneCandidates = useMemo(() => {
    const physical = unifiedOutputs.filter(
      (d) => !isVirtualCableDevice(d.name) && !isVoicemeeterInsertDevice(d.name)
    );
    return physical.length > 0 ? physical : unifiedOutputs;
  }, [unifiedOutputs]);

  // Virtual mic cable candidates for Bus B1 (VB-CABLE pairs + Ducks Microphone if installed)
  const micCableCandidates = useMemo(() => {
    const items: Array<{
      value: string;
      label: string;
      recordingName: string;
      cableId?: string;
    }> = [];
    if (setup.ducksVac.driverInstalled) {
      items.push({
        value: encodeDeviceOption(DUCKS_VIRTUAL_DEVICE_TYPE, "Ducks Microphone"),
        label: "Ducks Microphone (Native Virtual Mic)",
        recordingName: "Ducks Microphone",
      });
    }
    for (const pair of setup.cablePairs) {
      items.push({
        value: encodeDeviceOption(pair.playbackDeviceType, pair.playbackDeviceName),
        label: `${pair.label} — ${pair.playbackDeviceName} (Discord sees ${pair.recordingDeviceName})`,
        recordingName: pair.recordingDeviceName,
        cableId: pair.id,
      });
    }
    return items;
  }, [setup.cablePairs, setup.ducksVac.driverInstalled]);

  const voicemeeterInsertDevice = setup.voicemeeterInsertDevices[0];

  const selectedMic = decodeDeviceOption(micValue);
  const selectedHeadphones = decodeDeviceOption(headphonesValue);
  const selectedMicCable = decodeDeviceOption(micCableValue);
  const selectedPatchInput = decodeDeviceOption(patchInputValue);
  const selectedPatchOutput = decodeDeviceOption(patchOutputValue);

  const selectedMicCablePair = useMemo(() => {
    if (!selectedMicCable) return null;
    return (
      setup.cablePairs.find(
        (p) =>
          p.playbackDeviceName.toLowerCase() ===
          selectedMicCable.name.toLowerCase()
      ) ?? null
    );
  }, [selectedMicCable, setup.cablePairs]);

  const selectedDesktopPair = useMemo(() => {
    if (!desktopCableId) return null;
    return setup.cablePairs.find((p) => p.id === desktopCableId) ?? null;
  }, [desktopCableId, setup.cablePairs]);

  const isVoicemeeterSelected = Boolean(
    voicemeeterInsertDevice &&
      selectedPatchInput &&
      selectedPatchInput.type === voicemeeterInsertDevice.type &&
      selectedPatchInput.name === voicemeeterInsertDevice.name
  );

  const selectedPreset: StarterPreset | null =
    selectedPresetId === CLEAN_PRESET_ID
      ? null
      : STARTER_PRESETS.find((p) => p.id === selectedPresetId) ??
        STARTER_PRESETS[0];

  const activeTopology: SetupTopology = useMemo(() => {
    if (wizardMode === "patchbay") {
      if (isVoicemeeterSelected) {
        return "patchbay-voicemeeter";
      }
      return "patchbay-direct";
    }
    if (routeDesktopAudio && setup.cablePairs.length >= 2) {
      return "mixer-full-desktop";
    }
    return "mixer-voice-soundboard";
  }, [isVoicemeeterSelected, routeDesktopAudio, setup.cablePairs.length, wizardMode]);

  const micCableRecordingName = useMemo(() => {
    if (wizardMode === "patchbay") {
      if (isVoicemeeterSelected) {
        return (
          setup.voicemeeterRecordingDevices.find((d) =>
            /voicemeeter\s+out\s+b1/i.test(d.name)
          )?.name ?? "Voicemeeter Out B1"
        );
      }
      if (selectedPatchOutput) {
        return (
          resolveRecordingPartnerForPlayback(
            selectedPatchOutput.name,
            audioDevices
          ) ?? ""
        );
      }
      return "";
    }
    if (selectedMicCablePair) {
      return selectedMicCablePair.recordingDeviceName;
    }
    if (selectedMicCable) {
      return (
        resolveRecordingPartnerForPlayback(selectedMicCable.name, audioDevices) ??
        selectedMicCable.name
      );
    }
    return "";
  }, [
    audioDevices,
    isVoicemeeterSelected,
    selectedMicCable,
    selectedMicCablePair,
    selectedPatchOutput,
    setup.voicemeeterRecordingDevices,
    wizardMode,
  ]);

  const recommendations = useMemo(
    () =>
      buildWindowsDefaultRecommendations(
        {
          topology: activeTopology,
          headphonesName: selectedHeadphones?.name ?? "",
          desktopPlaybackCableName: selectedDesktopPair?.playbackDeviceName ?? "",
          micCableRecordingName,
          voicemeeterPlaybackName: setup.voicemeeterPlaybackDevices.find((d) =>
            /voicemeeter\s+input/i.test(d.name)
          )?.name,
          voicemeeterRecordingName: setup.voicemeeterRecordingDevices.find((d) =>
            /voicemeeter\s+out\s+b1/i.test(d.name)
          )?.name,
        },
        systemDefaults
      ),
    [
      activeTopology,
      micCableRecordingName,
      selectedDesktopPair,
      selectedHeadphones,
      setup.voicemeeterPlaybackDevices,
      setup.voicemeeterRecordingDevices,
      systemDefaults,
    ]
  );

  // Initialize sensible defaults whenever devices change
  useEffect(() => {
    if (!open) return;

    if (!modeTouched) {
      if (setup.voicemeeterInsertDevices.length > 0 && !mixer.enabled) {
        setWizardMode("patchbay");
      } else {
        setWizardMode("mixer");
      }
    }

    if (!micValue && micCandidates.length > 0) {
      const existingMic = mixer.strips.find(
        (s) => s.sourceKind === "MIXER_SOURCE_DEVICE" && s.deviceName
      );
      const match = existingMic
        ? micCandidates.find((d) => d.name === existingMic.deviceName)
        : undefined;
      const pick = match ?? micCandidates[0];
      setMicValue(encodeDeviceOption(pick.type, pick.name));
    }

    if (!headphonesValue && headphoneCandidates.length > 0) {
      const a1 = mixer.buses.find((b) => b.id === "A1");
      const match = a1?.deviceName
        ? headphoneCandidates.find((d) => d.name === a1.deviceName)
        : undefined;
      const pick = match ?? headphoneCandidates[0];
      setHeadphonesValue(encodeDeviceOption(pick.type, pick.name));
    }

    if (!micCableValue && micCableCandidates.length > 0) {
      const b1 = mixer.buses.find((b) => b.id === "B1");
      const match = b1?.deviceName
        ? micCableCandidates.find((c) => c.value.endsWith(`::${b1.deviceName}`))
        : undefined;
      // Prefer the 2nd cable for B1 when 2+ cables exist so cable 1 can be Desktop
      const preferred =
        match ??
        (setup.cablePairs.length >= 2
          ? micCableCandidates.find(
              (c) => c.cableId === setup.cablePairs[1].id
            )
          : undefined) ??
        micCableCandidates[0];
      setMicCableValue(preferred.value);
    }

    if (!desktopCableId && setup.cablePairs.length >= 2) {
      const micPairId = micCableValue
        ? setup.cablePairs.find((p) =>
            micCableValue.endsWith(`::${p.playbackDeviceName}`)
          )?.id
        : undefined;
      const candidate =
        setup.cablePairs.find((p) => p.id !== micPairId) ?? setup.cablePairs[0];
      if (candidate) {
        setDesktopCableId(candidate.id);
      }
    }

    if (!patchInputValue) {
      if (voicemeeterInsertDevice) {
        setPatchInputValue(
          encodeDeviceOption(
            voicemeeterInsertDevice.type,
            voicemeeterInsertDevice.name
          )
        );
        setPatchOutputValue(
          encodeDeviceOption(
            voicemeeterInsertDevice.type,
            voicemeeterInsertDevice.name
          )
        );
      } else if (ducks.currentAudioDevice.name) {
        const type = ducks.currentAudioDevice.type || "Windows Audio";
        setPatchInputValue(
          encodeDeviceOption(
            type,
            ducks.currentAudioDevice.inputDeviceName ||
              ducks.currentAudioDevice.name
          )
        );
        setPatchOutputValue(
          encodeDeviceOption(
            type,
            ducks.currentAudioDevice.outputDeviceName ||
              ducks.currentAudioDevice.name
          )
        );
      } else if (micCandidates.length > 0) {
        setPatchInputValue(
          encodeDeviceOption(micCandidates[0].type, micCandidates[0].name)
        );
      }
    }
  }, [
    desktopCableId,
    ducks.currentAudioDevice,
    headphoneCandidates,
    headphonesValue,
    micCableCandidates,
    micCableValue,
    micCandidates,
    micValue,
    mixer.buses,
    mixer.enabled,
    mixer.strips,
    modeTouched,
    open,
    patchInputValue,
    setup.cablePairs,
    setup.voicemeeterInsertDevices.length,
    voicemeeterInsertDevice,
  ]);

  const handleListDevices = useCallback(async () => {
    setIsLoadingDevices(true);
    setDeviceError(null);
    try {
      const response = await services.audio.ListAudioDevices();
      dispatch(setAudioDevices(response.devices ?? []));
      try {
        const currentRes = await services.audio.CurrentAudioDevice();
        if (currentRes.device) {
          dispatch(setAudioDevice(currentRes.device));
        }
      } catch {
        // Ignore when no audio device is active yet.
      }
      try {
        const vStatus = await services.audio.GetVirtualDriverStatus();
        setVirtualStatus(vStatus);
      } catch {
        // Optional status check.
      }
      try {
        const sysDefaults = await services.audio.GetSystemDefaultAudioDevices();
        setSystemDefaults(sysDefaults);
      } catch {
        // Optional on older engines.
      }
      if (window.ducksApi?.virtualDriver?.getStatus) {
        try {
          const iStatus = await window.ducksApi.virtualDriver.getStatus();
          setInstallerStatus(iStatus);
        } catch {
          // Optional installer status check.
        }
      }
    } catch (err) {
      setDeviceError(`Failed to list audio devices: ${String(err)}`);
    } finally {
      setIsLoadingDevices(false);
    }
  }, [dispatch]);

  useEffect(() => {
    if (!open) {
      setActiveStep(0);
      setHasAutoScanned(false);
      setModeTouched(false);
      setDefaultsMessage(null);
      return;
    }
    if (ducks.isRunning && !isLoadingDevices && !hasAutoScanned) {
      setHasAutoScanned(true);
      void handleListDevices();
    }
  }, [open, ducks.isRunning, isLoadingDevices, hasAutoScanned, handleListDevices]);

  const handleStartEngine = () => {
    services.processRunner.setExecConfig(
      settings.ducks.exe,
      settings.ducks.configPath
    );
    services.processRunner.start();
  };

  const applyStandaloneDevice = async (
    input: { type: string; name: string },
    output: { type: string; name: string }
  ) => {
    setDeviceError(null);
    dispatch(
      setAudioDevice({
        ...ducks.currentAudioDevice,
        type: input.type || output.type,
        name: input.name || output.name,
        inputDeviceName: input.name,
        outputDeviceName: output.name,
      })
    );
    if (!ducks.isRunning) {
      return;
    }
    try {
      await services.audio.SetAudioDevice({ input, output });
      const response = await services.audio.CurrentAudioDevice();
      if (response.device) {
        dispatch(setAudioDevice(response.device));
      }
    } catch (err) {
      setDeviceError(`Failed to switch audio device: ${String(err)}`);
    }
  };

  const handleUseVoicemeeterInsert = () => {
    if (!voicemeeterInsertDevice) return;
    const encoded = encodeDeviceOption(
      voicemeeterInsertDevice.type,
      voicemeeterInsertDevice.name
    );
    setPatchInputValue(encoded);
    setPatchOutputValue(encoded);
    void applyStandaloneDevice(
      { type: voicemeeterInsertDevice.type, name: voicemeeterInsertDevice.name },
      { type: voicemeeterInsertDevice.type, name: voicemeeterInsertDevice.name }
    );
  };

  const handlePatchInputChange = (e: SelectChangeEvent<string>) => {
    const val = e.target.value;
    setPatchInputValue(val);
    const decoded = decodeDeviceOption(val);
    if (!decoded) return;
    if (decoded.type.toUpperCase().includes("ASIO")) {
      setPatchOutputValue(val);
      void applyStandaloneDevice(decoded, decoded);
      return;
    }
    const outDecoded = decodeDeviceOption(patchOutputValue);
    if (outDecoded && !outDecoded.type.toUpperCase().includes("ASIO")) {
      void applyStandaloneDevice(decoded, outDecoded);
    }
  };

  const handlePatchOutputChange = (e: SelectChangeEvent<string>) => {
    const val = e.target.value;
    setPatchOutputValue(val);
    const decoded = decodeDeviceOption(val);
    if (!decoded) return;
    if (decoded.type.toUpperCase().includes("ASIO")) {
      setPatchInputValue(val);
      void applyStandaloneDevice(decoded, decoded);
      return;
    }
    const inDecoded = decodeDeviceOption(patchInputValue);
    if (inDecoded && !inDecoded.type.toUpperCase().includes("ASIO")) {
      void applyStandaloneDevice(inDecoded, decoded);
    }
  };

  const handleMicCableChange = (e: SelectChangeEvent<string>) => {
    const nextVal = e.target.value;
    setMicCableValue(nextVal);
    // Prevent selecting the same virtual cable for both Desktop Playback and Mic Out
    const nextPair = setup.cablePairs.find((p) =>
      nextVal.endsWith(`::${p.playbackDeviceName}`)
    );
    if (nextPair && nextPair.id === desktopCableId) {
      const other = setup.cablePairs.find((p) => p.id !== nextPair.id);
      setDesktopCableId(other?.id ?? "");
    }
  };

  const handleDesktopCableChange = (e: SelectChangeEvent<string>) => {
    const nextId = e.target.value;
    setDesktopCableId(nextId);
  };

  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    if (!ducks.isRunning || presetId === CLEAN_PRESET_ID) {
      return;
    }
    const preset = STARTER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (wizardMode === "patchbay") {
      dispatch(upsertSavedGraph(preset.graph));
      void dispatch(createAndEnable(preset.graph));
    } else {
      void services.audio.CreateGraph({ graph: preset.graph });
    }
  };

  const handleApplyWindowsDefaults = async (
    targetRoles = recommendations.filter((r) => r.recommendedDevice)
  ) => {
    if (!ducks.isRunning || targetRoles.length === 0) return;
    setDefaultsBusy(true);
    setDefaultsMessage(null);
    let lastDefaults: SystemDefaultAudioDevices | undefined;
    let appliedCount = 0;
    let lastError = "";
    try {
      for (const rec of targetRoles) {
        const res = await services.audio.SetSystemDefaultAudioDevice({
          role: rec.role,
          deviceName: rec.recommendedDevice,
        });
        if (res.defaults) {
          lastDefaults = res.defaults;
        }
        if (res.applied) {
          appliedCount += 1;
        } else {
          lastError = res.message;
        }
      }
      if (lastDefaults) {
        setSystemDefaults(lastDefaults);
      }
      setDefaultsMessage({
        severity: appliedCount === targetRoles.length ? "success" : "warning",
        text:
          appliedCount === targetRoles.length
            ? `Updated ${appliedCount} Windows default audio ${appliedCount === 1 ? "setting" : "settings"}.`
            : lastError || "Some Windows default settings could not be applied.",
      });
    } catch (err) {
      setDefaultsMessage({
        severity: "warning",
        text: `Failed to update Windows defaults: ${String(err)}`,
      });
    } finally {
      setDefaultsBusy(false);
    }
  };

  const handleSkip = () => {
    dispatch(setOnboardingCompleted(true));
    onClose();
  };

  const handleFinish = () => {
    if (wizardMode === "patchbay") {
      dispatch(setMixerEnabled(false));
      if (ducks.isRunning && mixer.enabled) {
        void services.audio.SetMixerState({
          state: {
            enabled: false,
            strips: mixer.strips,
            buses: mixer.buses,
          },
        });
      }
      const inDev = selectedPatchInput;
      const outDev = selectedPatchOutput ?? selectedPatchInput;
      if (inDev && outDev) {
        void applyStandaloneDevice(inDev, outDev);
      }
      if (selectedPreset) {
        dispatch(upsertSavedGraph(selectedPreset.graph));
        if (ducks.isRunning) {
          void dispatch(createAndEnable(selectedPreset.graph));
        } else {
          dispatch(setCurrentlyRunningGraph(selectedPreset.graph.id));
          if (window.ducksApi?.process && !window.ducksApi.process.isRunning()) {
            handleStartEngine();
          }
        }
      } else if (!ducks.isRunning && window.ducksApi?.process && !window.ducksApi.process.isRunning()) {
        handleStartEngine();
      }
      dispatch(setOnboardingCompleted(true));
      onClose();
      return;
    }

    // Studio Mixer mode: configure strips & buses cleanly
    const nextStrips: MixerStripConfig[] = mixer.strips.map((s) => ({ ...s, routes: [...s.routes] }));
    const nextBuses: MixerBusConfig[] = mixer.buses.map((b) => ({ ...b }));

    // Bus A1: Headphones
    const a1Idx = nextBuses.findIndex((b) => b.id === "A1");
    if (a1Idx >= 0 && selectedHeadphones) {
      nextBuses[a1Idx] = {
        ...nextBuses[a1Idx],
        deviceType: selectedHeadphones.type,
        deviceName: selectedHeadphones.name,
      };
    }

    // Bus B1: Virtual Mic Cable (or cleared if none)
    const b1Idx = nextBuses.findIndex((b) => b.id === "B1");
    if (b1Idx >= 0) {
      nextBuses[b1Idx] = {
        ...nextBuses[b1Idx],
        deviceType: selectedMicCable?.type ?? "Windows Audio",
        deviceName: selectedMicCable?.name ?? "",
      };
    }

    // Mic strip: route to B1 + B2 (keep A1 off to avoid self-echo)
    const micIdx = nextStrips.findIndex(
      (s) => s.id === "strip-mic" || s.sourceKind === "MIXER_SOURCE_DEVICE"
    );
    const micGraphId = selectedPreset ? selectedPreset.graph.id : "";
    if (micIdx >= 0) {
      nextStrips[micIdx] = {
        ...nextStrips[micIdx],
        sourceKind: "MIXER_SOURCE_DEVICE",
        deviceType: selectedMic?.type ?? nextStrips[micIdx].deviceType,
        deviceName: selectedMic?.name ?? nextStrips[micIdx].deviceName,
        graphId: micGraphId,
        fxBypass: false,
        routes: ["B1", "B2"],
      };
    }

    // Soundboard strip (if checked)
    if (includeSoundboard) {
      const existingSbIdx = nextStrips.findIndex(
        (s) => s.sourceKind === "MIXER_SOURCE_SOUNDBOARD"
      );
      if (existingSbIdx >= 0) {
        nextStrips[existingSbIdx] = {
          ...nextStrips[existingSbIdx],
          routes: Array.from(new Set([...nextStrips[existingSbIdx].routes, "A1", "B1"])),
        };
      } else {
        const emptyAuxIdx = nextStrips.findIndex(
          (s) =>
            s.id === "strip-aux" &&
            s.sourceKind === "MIXER_SOURCE_DEVICE" &&
            !s.deviceName
        );
        if (emptyAuxIdx >= 0) {
          nextStrips[emptyAuxIdx] = {
            ...nextStrips[emptyAuxIdx],
            name: "Soundboard",
            sourceKind: "MIXER_SOURCE_SOUNDBOARD",
            deviceName: "",
            routes: ["A1", "B1"],
          };
        } else if (nextStrips.length < 8) {
          nextStrips.push({
            id: "strip-soundboard",
            name: "Soundboard",
            sourceKind: "MIXER_SOURCE_SOUNDBOARD",
            deviceType: "Windows Audio",
            deviceName: "",
            appPid: 0,
            appName: "",
            gainDb: 0,
            muted: false,
            solo: false,
            mono: false,
            routes: ["A1", "B1"],
            graphId: "",
            fxBypass: false,
          });
        }
      }
    }

    // Full Desktop Playback strip (when 2-cable mode enabled)
    if (routeDesktopAudio && selectedDesktopPair) {
      const existingDesktopIdx = nextStrips.findIndex(
        (s) =>
          s.sourceKind === "MIXER_SOURCE_DEVICE" &&
          (/desktop/i.test(s.name) ||
            s.deviceName === selectedDesktopPair.recordingDeviceName)
      );
      if (existingDesktopIdx >= 0) {
        nextStrips[existingDesktopIdx] = {
          ...nextStrips[existingDesktopIdx],
          name: "Desktop Audio",
          deviceType: selectedDesktopPair.recordingDeviceType,
          deviceName: selectedDesktopPair.recordingDeviceName,
          routes: ["A1", "B2"],
        };
      } else {
        const freeIdx = nextStrips.findIndex(
          (s) =>
            s.sourceKind === "MIXER_SOURCE_DEVICE" &&
            s.id !== "strip-mic" &&
            !s.deviceName
        );
        if (freeIdx >= 0) {
          nextStrips[freeIdx] = {
            ...nextStrips[freeIdx],
            name: "Desktop Audio",
            deviceType: selectedDesktopPair.recordingDeviceType,
            deviceName: selectedDesktopPair.recordingDeviceName,
            routes: ["A1", "B2"],
          };
        } else if (nextStrips.length < 8) {
          nextStrips.push({
            id: "strip-desktop",
            name: "Desktop Audio",
            sourceKind: "MIXER_SOURCE_DEVICE",
            deviceType: selectedDesktopPair.recordingDeviceType,
            deviceName: selectedDesktopPair.recordingDeviceName,
            appPid: 0,
            appName: "",
            gainDb: 0,
            muted: false,
            solo: false,
            mono: false,
            routes: ["A1", "B2"],
            graphId: "",
            fxBypass: false,
          });
        }
      }
    }

    const nextState = {
      enabled: true,
      strips: nextStrips,
      buses: nextBuses,
    };
    dispatch(hydrateMixerState(nextState));

    if (ducks.isRunning) {
      void (async () => {
        if (selectedPreset) {
          await services.audio.CreateGraph({ graph: selectedPreset.graph });
        }
        await services.audio.SetMixerState({ state: nextState });
      })();
    } else if (window.ducksApi?.process && !window.ducksApi.process.isRunning()) {
      handleStartEngine();
    }

    dispatch(setOnboardingCompleted(true));
    onClose();
  };

  const actionableRecs = recommendations.filter((r) => r.recommendedDevice);
  const mismatchedCount = actionableRecs.filter((r) => r.status === "mismatch").length;

  return (
    <Dialog
      open={open}
      onClose={handleSkip}
      maxWidth="md"
      fullWidth
      data-testid="onboarding-wizard"
      PaperProps={{
        sx: {
          bgcolor: "#16325b",
          border: "1px solid rgba(147, 197, 253, 0.24)",
          borderRadius: "16px",
          backgroundImage: "none",
          boxShadow: "0 24px 64px rgba(2, 6, 23, 0.72)",
        },
      }}
    >
      <DialogTitle sx={{ pb: 1.5, pt: 2.5, px: 3 }}>
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1.25, mb: 2 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
            <Box
              sx={{
                width: 34,
                height: 34,
                borderRadius: "10px",
                bgcolor: alpha(DECK_COLORS.yellow, 0.14),
                border: `1px solid ${alpha(DECK_COLORS.yellow, 0.35)}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <AutoAwesomeRoundedIcon
                sx={{ color: DECK_COLORS.yellow, fontSize: 20 }}
              />
            </Box>
            <Box>
              <Typography
                variant="h6"
                sx={{ color: "#f8fafc", fontWeight: 800, lineHeight: 1.2 }}
              >
                Quick Setup Wizard
              </Typography>
              <Typography variant="caption" sx={{ color: "#b6cbe6" }}>
                Auto-detects your hardware and wires Ducks cleanly in under a minute
              </Typography>
            </Box>
          </Box>
          <Box sx={{ display: "flex", gap: 1 }}>
            {!ducks.isRunning && (
              <Button
                size="small"
                variant="contained"
                startIcon={<PlayArrowRoundedIcon />}
                onClick={handleStartEngine}
                sx={{
                  bgcolor: DECK_COLORS.ledGreen,
                  color: "#071122",
                  fontWeight: 800,
                  textTransform: "none",
                  borderRadius: "8px",
                  "&:hover": { bgcolor: "#16a34a" },
                }}
              >
                Start Engine
              </Button>
            )}
            <Button
              size="small"
              variant="outlined"
              startIcon={
                isLoadingDevices ? (
                  <CircularProgress size={14} color="inherit" />
                ) : (
                  <SyncRoundedIcon />
                )
              }
              onClick={() => void handleListDevices()}
              disabled={isLoadingDevices || !ducks.isRunning}
              data-testid="wizard-refresh-devices"
              sx={{
                borderColor: "rgba(147, 197, 253, 0.3)",
                color: "#dbeafe",
                textTransform: "none",
                fontWeight: 700,
                borderRadius: "8px",
              }}
            >
              {isLoadingDevices ? "Scanning..." : "Refresh"}
            </Button>
          </Box>
        </Box>

        <Stepper activeStep={activeStep} alternativeLabel>
          {STEPS.map((label) => (
            <Step
              key={label}
              sx={{
                "& .MuiStepLabel-label": {
                  color: "#94a3b8",
                  fontSize: "0.78rem",
                  fontWeight: 600,
                  "&.Mui-active": { color: DECK_COLORS.yellowLight, fontWeight: 700 },
                  "&.Mui-completed": { color: DECK_COLORS.ledGreen },
                },
                "& .MuiStepIcon-root": {
                  color: "rgba(148, 163, 184, 0.25)",
                  "&.Mui-active": { color: DECK_COLORS.yellow },
                  "&.Mui-completed": { color: DECK_COLORS.ledGreen },
                },
              }}
            >
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>
      </DialogTitle>

      <DialogContent sx={{ px: 3, py: 2, minHeight: 310 }}>
        {!ducks.isRunning && (
          <Alert
            severity="info"
            sx={{
              mb: 2,
              borderRadius: "10px",
              bgcolor: "rgba(41, 121, 255, 0.14)",
              color: "#e2e8f0",
              border: "1px solid rgba(96, 165, 250, 0.3)",
            }}
          >
            {ducks.isStarted
              ? "Starting the audio engine... devices will appear automatically in a moment."
              : "Start the audio engine to scan your microphones, headphones, and virtual cables."}
          </Alert>
        )}

        {deviceError && (
          <Alert
            severity="error"
            sx={{
              mb: 2,
              borderRadius: "10px",
              bgcolor: "rgba(239, 68, 68, 0.14)",
              color: "#fecaca",
              border: "1px solid rgba(248, 113, 113, 0.3)",
            }}
          >
            {deviceError}
          </Alert>
        )}

        {/* STEP 1: SETUP MODE */}
        {activeStep === 0 && (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 0.75,
              }}
            >
              <Typography variant="caption" sx={{ color: "#94a3b8", fontWeight: 700, mr: 0.5 }}>
                DETECTED ON THIS PC:
              </Typography>
              {setup.summaryBadges.map((badge) => (
                <Chip
                  key={badge.id}
                  size="small"
                  label={badge.label}
                  sx={{
                    height: 22,
                    fontSize: "0.68rem",
                    fontWeight: 700,
                    bgcolor:
                      badge.tone === "success"
                        ? "rgba(34, 197, 94, 0.16)"
                        : badge.tone === "warning"
                        ? "rgba(245, 158, 11, 0.16)"
                        : "rgba(41, 121, 255, 0.16)",
                    color:
                      badge.tone === "success"
                        ? DECK_COLORS.ledGreen
                        : badge.tone === "warning"
                        ? "#fde68a"
                        : "#bfdbfe",
                    border: `1px solid ${
                      badge.tone === "success"
                        ? "rgba(34, 197, 94, 0.38)"
                        : badge.tone === "warning"
                        ? "rgba(251, 191, 36, 0.42)"
                        : "rgba(96, 165, 250, 0.35)"
                    }`,
                  }}
                />
              ))}
            </Box>

            <Typography variant="subtitle1" sx={{ color: "#f8fafc", fontWeight: 700 }}>
              How do you want to use Ducks?
            </Typography>

            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                gap: 1.75,
              }}
            >
              {/* Mode 1: Studio Mixer + Patchbay FX */}
              <Paper
                elevation={0}
                role="button"
                tabIndex={0}
                data-testid="wizard-mode-mixer"
                onClick={() => {
                  setModeTouched(true);
                  setWizardMode("mixer");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setModeTouched(true);
                    setWizardMode("mixer");
                  }
                }}
                sx={{
                  p: 2,
                  borderRadius: "12px",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: 1.25,
                  bgcolor: wizardMode === "mixer" ? "#244c88" : "#122a4d",
                  border: `2px solid ${
                    wizardMode === "mixer"
                      ? DECK_COLORS.yellow
                      : "rgba(147, 197, 253, 0.16)"
                  }`,
                  backgroundImage: "none",
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <Typography variant="subtitle1" sx={{ color: "#f8fafc", fontWeight: 800 }}>
                    Studio Mixer + Patchbay FX
                  </Typography>
                  {wizardMode === "mixer" && (
                    <CheckCircleRoundedIcon sx={{ color: DECK_COLORS.yellow, fontSize: 20 }} />
                  )}
                </Box>
                <Typography variant="caption" sx={{ color: "#cbd5e1", lineHeight: 1.4 }}>
                  All-in-one audio hub: voice FX, soundboard, per-app mixing, and A1/B1/B2
                  output buses. Best if you want Ducks to replace Voicemeeter or include a
                  soundboard.
                </Typography>
                <SignalFlowDiagram
                  compact
                  topology={setup.cablePairs.length >= 2 ? "mixer-full-desktop" : "mixer-voice-soundboard"}
                  includeSoundboard
                />
              </Paper>

              {/* Mode 2: Patchbay FX Only */}
              <Paper
                elevation={0}
                role="button"
                tabIndex={0}
                data-testid="wizard-mode-patchbay"
                onClick={() => {
                  setModeTouched(true);
                  setWizardMode("patchbay");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setModeTouched(true);
                    setWizardMode("patchbay");
                  }
                }}
                sx={{
                  p: 2,
                  borderRadius: "12px",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: 1.25,
                  bgcolor: wizardMode === "patchbay" ? "#244c88" : "#122a4d",
                  border: `2px solid ${
                    wizardMode === "patchbay"
                      ? DECK_COLORS.yellow
                      : "rgba(147, 197, 253, 0.16)"
                  }`,
                  backgroundImage: "none",
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <Typography variant="subtitle1" sx={{ color: "#f8fafc", fontWeight: 800 }}>
                    Patchbay FX Only
                  </Typography>
                  {wizardMode === "patchbay" && (
                    <CheckCircleRoundedIcon sx={{ color: DECK_COLORS.yellow, fontSize: 20 }} />
                  )}
                </Box>
                <Typography variant="caption" sx={{ color: "#cbd5e1", lineHeight: 1.4 }}>
                  Lightweight FX rack passthrough. Plug Ducks into Voicemeeter&apos;s Pre-FX
                  Insert or route a single mic straight through your plugin graph.
                </Typography>
                <SignalFlowDiagram
                  compact
                  topology={
                    setup.voicemeeterInsertDevices.length > 0
                      ? "patchbay-voicemeeter"
                      : "patchbay-direct"
                  }
                />
              </Paper>
            </Box>
          </Box>
        )}

        {/* STEP 2: WIRE AUDIO */}
        {activeStep === 1 && (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <SignalFlowDiagram
              topology={activeTopology}
              micName={
                wizardMode === "mixer"
                  ? selectedMic?.name
                  : selectedPatchInput?.name
              }
              headphonesName={selectedHeadphones?.name}
              desktopCablePlaybackName={selectedDesktopPair?.playbackDeviceName}
              desktopCableRecordingName={selectedDesktopPair?.recordingDeviceName}
              micCablePlaybackName={
                wizardMode === "mixer"
                  ? selectedMicCable?.name
                  : selectedPatchOutput?.name
              }
              micCableRecordingName={micCableRecordingName}
              includeSoundboard={includeSoundboard}
              voicemeeterRecordingName={
                setup.voicemeeterRecordingDevices.find((d) =>
                  /voicemeeter\s+out\s+b1/i.test(d.name)
                )?.name
              }
            />

            {wizardMode === "patchbay" ? (
              <>
                {voicemeeterInsertDevice && (
                  <Paper
                    elevation={0}
                    sx={{
                      p: 1.75,
                      borderRadius: "12px",
                      bgcolor: isVoicemeeterSelected
                        ? alpha(DECK_COLORS.ledGreen, 0.12)
                        : alpha(DECK_COLORS.yellow, 0.1),
                      border: `1px solid ${
                        isVoicemeeterSelected
                          ? alpha(DECK_COLORS.ledGreen, 0.4)
                          : alpha(DECK_COLORS.yellow, 0.35)
                      }`,
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 1.5,
                      backgroundImage: "none",
                    }}
                  >
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
                      <TuneRoundedIcon
                        sx={{
                          color: isVoicemeeterSelected
                            ? DECK_COLORS.ledGreen
                            : DECK_COLORS.yellow,
                          fontSize: 20,
                        }}
                      />
                      <Box>
                        <Typography variant="subtitle2" sx={{ color: "#f8fafc", fontWeight: 700 }}>
                          Voicemeeter Insert Detected
                        </Typography>
                        <Typography variant="caption" sx={{ color: "#cbd5e1" }}>
                          {voicemeeterInsertDevice.name}
                        </Typography>
                      </Box>
                    </Box>
                    <Button
                      size="small"
                      variant="contained"
                      data-testid="wizard-use-voicemeeter"
                      disabled={isVoicemeeterSelected}
                      onClick={handleUseVoicemeeterInsert}
                      startIcon={
                        isVoicemeeterSelected ? (
                          <CheckCircleRoundedIcon sx={{ fontSize: 16 }} />
                        ) : undefined
                      }
                      sx={{
                        bgcolor: isVoicemeeterSelected
                          ? DECK_COLORS.ledGreen
                          : DECK_COLORS.yellow,
                        color: "#071122",
                        fontWeight: 800,
                        textTransform: "none",
                        borderRadius: "8px",
                        "&.Mui-disabled": {
                          bgcolor: alpha(DECK_COLORS.ledGreen, 0.3),
                          color: "#dcfce7",
                        },
                      }}
                    >
                      {isVoicemeeterSelected
                        ? "Voicemeeter Selected"
                        : "Use Voicemeeter Insert"}
                    </Button>
                  </Paper>
                )}

                <Paper
                  elevation={0}
                  sx={{
                    p: 2,
                    borderRadius: "12px",
                    bgcolor: "#1d3f73",
                    border: "1px solid rgba(147, 197, 253, 0.18)",
                    display: "grid",
                    gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                    gap: 1.5,
                    backgroundImage: "none",
                  }}
                >
                  <FormControl fullWidth size="small">
                    <InputLabel id="wizard-patch-input" sx={{ color: "#94a3b8" }}>
                      Input Device
                    </InputLabel>
                    <Select
                      labelId="wizard-patch-input"
                      value={
                        unifiedInputs.some(
                          (d) => encodeDeviceOption(d.type, d.name) === patchInputValue
                        )
                          ? patchInputValue
                          : ""
                      }
                      label="Input Device"
                      onChange={handlePatchInputChange}
                      data-testid="wizard-patch-input-select"
                      sx={selectSx}
                    >
                      {unifiedInputs.map((d) => {
                        const val = encodeDeviceOption(d.type, d.name);
                        return (
                          <MenuItem key={`pi:${val}`} value={val}>
                            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
                              <Typography variant="body2" noWrap>{d.name}</Typography>
                              <DeviceTagChip device={d} />
                            </Box>
                          </MenuItem>
                        );
                      })}
                    </Select>
                  </FormControl>

                  <FormControl fullWidth size="small">
                    <InputLabel id="wizard-patch-output" sx={{ color: "#94a3b8" }}>
                      Output Device
                    </InputLabel>
                    <Select
                      labelId="wizard-patch-output"
                      value={
                        unifiedOutputs.some(
                          (d) => encodeDeviceOption(d.type, d.name) === patchOutputValue
                        )
                          ? patchOutputValue
                          : ""
                      }
                      label="Output Device"
                      onChange={handlePatchOutputChange}
                      data-testid="wizard-patch-output-select"
                      sx={selectSx}
                    >
                      {unifiedOutputs.map((d) => {
                        const val = encodeDeviceOption(d.type, d.name);
                        return (
                          <MenuItem key={`po:${val}`} value={val}>
                            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
                              <Typography variant="body2" noWrap>{d.name}</Typography>
                              <DeviceTagChip device={d} />
                            </Box>
                          </MenuItem>
                        );
                      })}
                    </Select>
                  </FormControl>
                </Paper>
              </>
            ) : (
              <>
                <Paper
                  elevation={0}
                  sx={{
                    p: 2,
                    borderRadius: "12px",
                    bgcolor: "#1d3f73",
                    border: "1px solid rgba(147, 197, 253, 0.18)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 1.75,
                    backgroundImage: "none",
                  }}
                >
                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                      gap: 1.5,
                    }}
                  >
                    <FormControl fullWidth size="small">
                      <InputLabel id="wizard-mixer-mic" sx={{ color: "#94a3b8" }}>
                        Your Microphone
                      </InputLabel>
                      <Select
                        labelId="wizard-mixer-mic"
                        value={
                          micCandidates.some(
                            (d) => encodeDeviceOption(d.type, d.name) === micValue
                          )
                            ? micValue
                            : ""
                        }
                        label="Your Microphone"
                        onChange={(e) => setMicValue(e.target.value)}
                        data-testid="wizard-mixer-mic-select"
                        sx={selectSx}
                      >
                        {micCandidates.map((d) => {
                          const val = encodeDeviceOption(d.type, d.name);
                          return (
                            <MenuItem key={`mm:${val}`} value={val}>
                              <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
                                <Typography variant="body2" noWrap>{d.name}</Typography>
                                <DeviceTagChip device={d} />
                              </Box>
                            </MenuItem>
                          );
                        })}
                      </Select>
                    </FormControl>

                    <FormControl fullWidth size="small">
                      <InputLabel id="wizard-mixer-hp" sx={{ color: "#94a3b8" }}>
                        Your Headphones / Monitor (Bus A1)
                      </InputLabel>
                      <Select
                        labelId="wizard-mixer-hp"
                        value={
                          headphoneCandidates.some(
                            (d) => encodeDeviceOption(d.type, d.name) === headphonesValue
                          )
                            ? headphonesValue
                            : ""
                        }
                        label="Your Headphones / Monitor (Bus A1)"
                        onChange={(e) => setHeadphonesValue(e.target.value)}
                        data-testid="wizard-mixer-headphones-select"
                        sx={selectSx}
                      >
                        {headphoneCandidates.map((d) => {
                          const val = encodeDeviceOption(d.type, d.name);
                          return (
                            <MenuItem key={`mh:${val}`} value={val}>
                              <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
                                <Typography variant="body2" noWrap>{d.name}</Typography>
                                <DeviceTagChip device={d} />
                              </Box>
                            </MenuItem>
                          );
                        })}
                      </Select>
                    </FormControl>
                  </Box>

                  <FormControl fullWidth size="small">
                    <InputLabel id="wizard-mixer-mic-cable" sx={{ color: "#94a3b8" }}>
                      Virtual Mic Cable (Bus B1 → Discord / Zoom)
                    </InputLabel>
                    <Select
                      labelId="wizard-mixer-mic-cable"
                      displayEmpty
                      value={
                        micCableCandidates.some((c) => c.value === micCableValue)
                          ? micCableValue
                          : ""
                      }
                      label="Virtual Mic Cable (Bus B1 → Discord / Zoom)"
                      onChange={handleMicCableChange}
                      data-testid="wizard-mixer-mic-cable-select"
                      sx={selectSx}
                    >
                      <MenuItem value="">
                        <em>None (Local preview only)</em>
                      </MenuItem>
                      {micCableCandidates.map((c) => (
                        <MenuItem key={c.value} value={c.value}>
                          {c.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>

                  {setup.cablePairs.length >= 2 && (
                    <Box
                      sx={{
                        p: 1.25,
                        borderRadius: "10px",
                        bgcolor: "#102544",
                        border: "1px solid rgba(147, 197, 253, 0.16)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 1,
                      }}
                    >
                      <FormControlLabel
                        control={
                          <Checkbox
                            size="small"
                            checked={routeDesktopAudio}
                            onChange={(_e, checked) => setRouteDesktopAudio(checked)}
                            data-testid="wizard-mixer-desktop-toggle"
                            sx={{ color: "#93c5fd", "&.Mui-checked": { color: DECK_COLORS.yellow } }}
                          />
                        }
                        label={
                          <Typography variant="body2" sx={{ color: "#f1f5f9", fontWeight: 700, fontSize: "0.82rem" }}>
                            Also route Windows Desktop Playback through Ducks (uses 2nd cable)
                          </Typography>
                        }
                      />
                      {routeDesktopAudio && (
                        <FormControl fullWidth size="small">
                          <InputLabel id="wizard-mixer-desktop-cable" sx={{ color: "#94a3b8" }}>
                            Desktop Playback Cable (Windows Default Playback)
                          </InputLabel>
                          <Select
                            labelId="wizard-mixer-desktop-cable"
                            value={
                              setup.cablePairs.some((p) => p.id === desktopCableId)
                                ? desktopCableId
                                : ""
                            }
                            label="Desktop Playback Cable (Windows Default Playback)"
                            onChange={handleDesktopCableChange}
                            data-testid="wizard-mixer-desktop-cable-select"
                            sx={selectSx}
                          >
                            {setup.cablePairs.map((pair) => {
                              const isUsedByMic = selectedMicCablePair?.id === pair.id;
                              return (
                                <MenuItem
                                  key={pair.id}
                                  value={pair.id}
                                  disabled={isUsedByMic}
                                >
                                  {pair.label} — {pair.playbackDeviceName}
                                  {isUsedByMic ? " (already used for Mic Out)" : ""}
                                </MenuItem>
                              );
                            })}
                          </Select>
                        </FormControl>
                      )}
                    </Box>
                  )}

                  <FormControlLabel
                    control={
                      <Checkbox
                        size="small"
                        checked={includeSoundboard}
                        onChange={(_e, checked) => setIncludeSoundboard(checked)}
                        data-testid="wizard-mixer-soundboard-toggle"
                        sx={{ color: "#93c5fd", "&.Mui-checked": { color: DECK_COLORS.yellow } }}
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ color: "#f1f5f9", fontWeight: 600, fontSize: "0.82rem" }}>
                        Include Soundboard channel (plays to Headphones + Voice Chat)
                      </Typography>
                    }
                  />
                </Paper>

                {!setup.hasAnyVirtualCable && !setup.ducksVac.driverInstalled && (
                  <Alert
                    severity="warning"
                    data-testid="wizard-no-cable-helper"
                    action={
                      <Box sx={{ display: "flex", gap: 0.75, alignItems: "center" }}>
                        <Button
                          color="inherit"
                          size="small"
                          startIcon={<DownloadRoundedIcon sx={{ fontSize: 15 }} />}
                          onClick={() => openExternalUrl(VB_CABLE_DOWNLOAD_URL)}
                          sx={{ textTransform: "none", fontWeight: 700, whiteSpace: "nowrap" }}
                        >
                          Download VB-CABLE
                        </Button>
                        <Button
                          color="inherit"
                          size="small"
                          onClick={() => void handleListDevices()}
                          disabled={!ducks.isRunning}
                          sx={{ textTransform: "none", fontWeight: 700, whiteSpace: "nowrap" }}
                        >
                          Re-scan
                        </Button>
                      </Box>
                    }
                    sx={{
                      borderRadius: "10px",
                      bgcolor: "rgba(245, 158, 11, 0.14)",
                      color: "#fde68a",
                      border: "1px solid rgba(251, 191, 36, 0.35)",
                    }}
                  >
                    No virtual audio cable detected. To send your processed mic to Discord,
                    Zoom, or OBS, install free <strong>VB-CABLE</strong> (takes 30 seconds),
                    or continue for local headphone preview only.
                  </Alert>
                )}
              </>
            )}
          </Box>
        )}

        {/* STEP 3: VOICE SOUND */}
        {activeStep === 2 && (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <Box>
              <Typography variant="subtitle1" sx={{ color: "#f8fafc", fontWeight: 700 }}>
                Pick Your Voice Sound
              </Typography>
              <Typography variant="caption" sx={{ color: "#b6cbe6" }}>
                {ducks.isRunning
                  ? "Click a preset to audition it live, or choose Clean / No Voice FX."
                  : "Choose a starting voice preset. Every preset uses native low-latency Ducks DSP."}
              </Typography>
            </Box>

            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                gap: 1.5,
              }}
            >
              {STARTER_PRESETS.map((preset) => {
                const isSelected = preset.id === selectedPresetId;
                return (
                  <Paper
                    key={preset.id}
                    elevation={0}
                    role="button"
                    tabIndex={0}
                    data-testid={`wizard-preset-${preset.id}`}
                    onClick={() => handleSelectPreset(preset.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelectPreset(preset.id);
                      }
                    }}
                    sx={{
                      p: 2,
                      borderRadius: "12px",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: 0.75,
                      bgcolor: isSelected ? "#244c88" : "#122a4d",
                      border: `2px solid ${
                        isSelected ? preset.accentColor : "rgba(147, 197, 253, 0.16)"
                      }`,
                      backgroundImage: "none",
                      "&:hover": { borderColor: preset.accentColor },
                    }}
                  >
                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                        <Box
                          sx={{
                            width: 9,
                            height: 9,
                            borderRadius: "50%",
                            bgcolor: preset.accentColor,
                          }}
                        />
                        <Typography variant="subtitle2" sx={{ color: "#f8fafc", fontWeight: 800 }}>
                          {preset.name}
                        </Typography>
                      </Box>
                      {isSelected && (
                        <CheckCircleRoundedIcon sx={{ fontSize: 18, color: preset.accentColor }} />
                      )}
                    </Box>
                    <Typography variant="caption" sx={{ color: "#cbd5e1", lineHeight: 1.4 }}>
                      {preset.tagline}
                    </Typography>
                  </Paper>
                );
              })}

              {/* Clean / No Voice FX option */}
              <Paper
                elevation={0}
                role="button"
                tabIndex={0}
                data-testid="wizard-preset-none"
                onClick={() => handleSelectPreset(CLEAN_PRESET_ID)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleSelectPreset(CLEAN_PRESET_ID);
                  }
                }}
                sx={{
                  p: 2,
                  borderRadius: "12px",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: 0.75,
                  bgcolor: selectedPresetId === CLEAN_PRESET_ID ? "#244c88" : "#122a4d",
                  border: `2px solid ${
                    selectedPresetId === CLEAN_PRESET_ID
                      ? "#93c5fd"
                      : "rgba(147, 197, 253, 0.16)"
                  }`,
                  backgroundImage: "none",
                  "&:hover": { borderColor: "#93c5fd" },
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                  <Typography variant="subtitle2" sx={{ color: "#f8fafc", fontWeight: 800 }}>
                    Clean / No Voice FX
                  </Typography>
                  {selectedPresetId === CLEAN_PRESET_ID && (
                    <CheckCircleRoundedIcon sx={{ fontSize: 18, color: "#93c5fd" }} />
                  )}
                </Box>
                <Typography variant="caption" sx={{ color: "#cbd5e1", lineHeight: 1.4 }}>
                  Pass your microphone through dry — great for Soundboard-only setups or
                  building your own chain later.
                </Typography>
              </Paper>
            </Box>

            <MicCheckCard
              compact
              isEngineRunning={ducks.isRunning}
              activeGraphId={selectedPreset?.graph.id ?? ""}
            />
          </Box>
        )}

        {/* STEP 4: WINDOWS SOUND SETTINGS & GO LIVE */}
        {activeStep === 3 && (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1.75 }}>
            <Box>
              <Typography variant="subtitle1" sx={{ color: "#f8fafc", fontWeight: 700 }}>
                Ready to Go Live
              </Typography>
              <Typography variant="caption" sx={{ color: "#b6cbe6" }}>
                Review your signal flow and sync your Windows Sound Settings below.
              </Typography>
            </Box>

            <SignalFlowDiagram
              topology={activeTopology}
              micName={
                wizardMode === "mixer"
                  ? selectedMic?.name
                  : selectedPatchInput?.name
              }
              headphonesName={selectedHeadphones?.name}
              desktopCablePlaybackName={selectedDesktopPair?.playbackDeviceName}
              desktopCableRecordingName={selectedDesktopPair?.recordingDeviceName}
              micCablePlaybackName={
                wizardMode === "mixer"
                  ? selectedMicCable?.name
                  : selectedPatchOutput?.name
              }
              micCableRecordingName={micCableRecordingName}
              includeSoundboard={includeSoundboard}
              voicemeeterRecordingName={
                setup.voicemeeterRecordingDevices.find((d) =>
                  /voicemeeter\s+out\s+b1/i.test(d.name)
                )?.name
              }
            />

            {/* Windows Sound Settings Checklist */}
            <Paper
              elevation={0}
              sx={{
                p: 2,
                borderRadius: "12px",
                bgcolor: "#1d3f73",
                border: "1px solid rgba(147, 197, 253, 0.2)",
                display: "flex",
                flexDirection: "column",
                gap: 1.25,
                backgroundImage: "none",
              }}
            >
              <Box
                sx={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 1,
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                  <Typography variant="subtitle2" sx={{ color: "#f8fafc", fontWeight: 800 }}>
                    Windows Sound Settings
                  </Typography>
                  <Tooltip
                    title="You can also change these manually in Windows Settings → System → Sound (or Control Panel → Sound)."
                    placement="top"
                  >
                    <IconButton size="small" sx={{ color: "#cbd5e1", p: 0.25 }} aria-label="Windows sound settings help">
                      <HelpOutlineRoundedIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Tooltip>
                </Box>
                <Box sx={{ display: "flex", gap: 1 }}>
                  {actionableRecs.length > 0 && (
                    <Button
                      size="small"
                      variant="contained"
                      disabled={!ducks.isRunning || defaultsBusy}
                      data-testid="wizard-apply-windows-defaults"
                      onClick={() => void handleApplyWindowsDefaults()}
                      sx={{
                        bgcolor: mismatchedCount > 0 ? DECK_COLORS.yellow : DECK_COLORS.ledGreen,
                        color: "#071122",
                        fontWeight: 800,
                        fontSize: "0.72rem",
                        textTransform: "none",
                        borderRadius: "7px",
                      }}
                    >
                      {defaultsBusy ? "Applying..." : "Apply All to Windows"}
                    </Button>
                  )}
                  <Button
                    size="small"
                    variant="outlined"
                    endIcon={<OpenInNewRoundedIcon sx={{ fontSize: 13 }} />}
                    onClick={() => openWindowsSoundSettings("sound")}
                    sx={{
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      textTransform: "none",
                      borderRadius: "7px",
                      borderColor: "rgba(147, 197, 253, 0.3)",
                      color: "#dbeafe",
                    }}
                  >
                    Open Sound Settings
                  </Button>
                </Box>
              </Box>

              <Box sx={{ display: "flex", flexDirection: "column", gap: 0.85 }}>
                {recommendations.map((rec) => (
                  <Box
                    key={rec.role}
                    sx={{
                      p: 1.1,
                      borderRadius: "8px",
                      bgcolor: "#102544",
                      border: "1px solid rgba(147, 197, 253, 0.14)",
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 1,
                    }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" sx={{ color: "#f8fafc", fontWeight: 700, fontSize: "0.8rem" }}>
                        {rec.label}:{" "}
                        <Box component="span" sx={{ color: DECK_COLORS.yellowLight }}>
                          {rec.recommendedDevice || "Keep current"}
                        </Box>
                      </Typography>
                      <Typography variant="caption" sx={{ color: "#94a3b8", display: "block" }}>
                        {rec.note}
                        {rec.currentDevice ? ` (Currently: ${rec.currentDevice})` : ""}
                      </Typography>
                    </Box>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                      {rec.status === "matched" && (
                        <Chip
                          size="small"
                          icon={<CheckCircleRoundedIcon sx={{ fontSize: 13 }} />}
                          label="Matched"
                          sx={{
                            height: 22,
                            fontSize: "0.66rem",
                            fontWeight: 700,
                            bgcolor: "rgba(34, 197, 94, 0.16)",
                            color: DECK_COLORS.ledGreen,
                          }}
                        />
                      )}
                      {rec.status === "mismatch" && (
                        <>
                          <Chip
                            size="small"
                            icon={<WarningAmberRoundedIcon sx={{ fontSize: 13 }} />}
                            label="Needs update"
                            sx={{
                              height: 22,
                              fontSize: "0.66rem",
                              fontWeight: 700,
                              bgcolor: "rgba(245, 158, 11, 0.18)",
                              color: "#fde68a",
                            }}
                          />
                          <Button
                            size="small"
                            variant="outlined"
                            disabled={!ducks.isRunning || defaultsBusy}
                            onClick={() => void handleApplyWindowsDefaults([rec])}
                            sx={{
                              py: 0.2,
                              px: 1,
                              fontSize: "0.68rem",
                              fontWeight: 700,
                              textTransform: "none",
                              borderRadius: "6px",
                              borderColor: "rgba(255, 212, 59, 0.4)",
                              color: DECK_COLORS.yellowLight,
                            }}
                          >
                            Apply
                          </Button>
                        </>
                      )}
                    </Box>
                  </Box>
                ))}
              </Box>

              {defaultsMessage && (
                <Alert
                  severity={defaultsMessage.severity}
                  sx={{ borderRadius: "8px", py: 0.25 }}
                >
                  {defaultsMessage.text}
                </Alert>
              )}
            </Paper>

            <Paper
              elevation={0}
              sx={{
                px: 2,
                py: 1,
                borderRadius: "10px",
                bgcolor: "#122a4d",
                border: "1px solid rgba(147, 197, 253, 0.16)",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1,
                backgroundImage: "none",
              }}
            >
              <FormControlLabel
                control={
                  <Switch
                    checked={settings.ducks.autoStartEngine !== false}
                    onChange={(_e, checked) =>
                      dispatch(setAutoStartEngine(checked))
                    }
                    sx={{
                      "& .MuiSwitch-switchBase.Mui-checked": {
                        color: DECK_COLORS.ledGreen,
                      },
                      "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                        backgroundColor: DECK_COLORS.green,
                      },
                    }}
                  />
                }
                label={
                  <Typography variant="body2" sx={{ color: "#f8fafc", fontWeight: 700, fontSize: "0.82rem" }}>
                    Start audio engine automatically when Ducks launches
                  </Typography>
                }
              />
              <Chip
                size="small"
                label={`Preset: ${selectedPreset?.name ?? "Clean / No Voice FX"}`}
                sx={{
                  bgcolor: "#071122",
                  color: "#bfdbfe",
                  border: "1px solid rgba(147, 197, 253, 0.22)",
                  fontWeight: 700,
                }}
              />
            </Paper>
          </Box>
        )}
      </DialogContent>

      <DialogActions
        sx={{
          px: 3,
          py: 2,
          borderTop: "1px solid rgba(147, 197, 253, 0.14)",
          justifyContent: "space-between",
        }}
      >
        <Button
          onClick={handleSkip}
          data-testid="wizard-skip-button"
          sx={{
            color: "#94a3b8",
            textTransform: "none",
            fontWeight: 600,
            "&:hover": { color: "#e2e8f0" },
          }}
        >
          Skip Setup
        </Button>

        <Box sx={{ display: "flex", gap: 1.25 }}>
          {activeStep > 0 && (
            <Button
              onClick={() => setActiveStep((prev) => prev - 1)}
              variant="outlined"
              sx={{
                textTransform: "none",
                fontWeight: 700,
                borderRadius: "8px",
                borderColor: "rgba(147, 197, 253, 0.3)",
                color: "#dbeafe",
              }}
            >
              Back
            </Button>
          )}
          {activeStep < STEPS.length - 1 ? (
            <Button
              onClick={() => setActiveStep((prev) => prev + 1)}
              variant="contained"
              data-testid="wizard-next-button"
              sx={{
                textTransform: "none",
                fontWeight: 800,
                borderRadius: "8px",
                bgcolor: "#2979ff",
                px: 2.5,
                "&:hover": { bgcolor: "#1d4ed8" },
              }}
            >
              Next
            </Button>
          ) : (
            <Button
              onClick={handleFinish}
              variant="contained"
              startIcon={<RocketLaunchRoundedIcon sx={{ fontSize: 18 }} />}
              data-testid="wizard-finish-button"
              sx={{
                textTransform: "none",
                fontWeight: 800,
                borderRadius: "8px",
                bgcolor: DECK_COLORS.ledGreen,
                color: "#071122",
                px: 2.5,
                "&:hover": { bgcolor: "#16a34a" },
              }}
            >
              Finish &amp; Go Live
            </Button>
          )}
        </Box>
      </DialogActions>
    </Dialog>
  );
};

export default OnboardingWizard;
