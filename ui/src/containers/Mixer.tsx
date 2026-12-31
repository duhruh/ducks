import AddRoundedIcon from "@mui/icons-material/AddRounded";
import AppsRoundedIcon from "@mui/icons-material/AppsRounded";
import CableRoundedIcon from "@mui/icons-material/CableRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import EqualizerRoundedIcon from "@mui/icons-material/EqualizerRounded";
import ExpandLessRoundedIcon from "@mui/icons-material/ExpandLessRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import LibraryMusicRoundedIcon from "@mui/icons-material/LibraryMusicRounded";
import MicRoundedIcon from "@mui/icons-material/MicRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import UnfoldLessRoundedIcon from "@mui/icons-material/UnfoldLessRounded";
import UnfoldMoreRoundedIcon from "@mui/icons-material/UnfoldMoreRounded";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Chip,
  Collapse,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Slider,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { protoToGraph } from "../components/graph/types";
import MixerMeter from "../components/MixerMeter";
import { useMidiLearn } from "../contexts/MidiContext";
import { STARTER_PRESETS } from "../data/starterPresets";
import { setAudioDevice, setAudioDevices } from "../reducers/ducks";
import { setEditGraph, setOwnedGraphName } from "../reducers/graph";
import {
  removeMidiMapping,
  removeMidiMappingsForStrip,
  updateMidiMapping,
} from "../reducers/midi";
import {
  addMixerStrip,
  removeMixerStrip,
  setAllBusesCollapsed,
  setAllStripsCollapsed,
  setMixerEnabled,
  setRunningApps,
  setShowInputFaders,
  setShowOutputFaders,
  toggleBusCollapsed,
  toggleStripCollapsed,
  toggleStripRoute,
  updateMixerBus,
  updateMixerStrip,
} from "../reducers/mixer";
import {
  formatHotkeyLabel,
  formatMidiControlCode,
  formatMidiInputFriendly,
  getMidiTargetKey,
} from "../services/MidiService";
import { soundboardEngine } from "../services/SoundboardEngine";
import { services } from "../store";
import {
  selectDashboard,
  selectDucks,
  selectMidi,
  selectMixer,
  selectSettings,
  useAppDispatch,
} from "../store/hooks";
import { DECK_COLORS } from "../theme";
import type {
  VirtualDriverActionResult,
  VirtualDriverInstallerStatus,
} from "../types/ducksApi";
import type {
  MeterLevel,
  MidiTarget,
  MixerBusConfig,
  MixerSourceKind,
  MixerState,
  MixerStripConfig,
  VirtualDriverStatus,
} from "../types/models";

const DUCKS_VIRTUAL_DEVICE_TYPE = "Ducks Virtual";
const DUCKS_VIRTUAL_INPUT_ENDPOINTS = ["Ducks Game", "Ducks Chat", "Ducks Media"];
const DUCKS_VIRTUAL_OUTPUT_ENDPOINTS = ["Ducks Microphone", "Ducks Stream"];

const BUS_HINTS: Record<string, string> = {
  A1: "Local Monitor (Headphones)",
  A2: "Secondary Monitor (Speakers)",
  B1: "Ducks Microphone / Chat Out (Discord/Zoom)",
  B2: "Ducks Stream Mix (OBS / Recording)",
};

const BUS_SHORT_HINTS: Record<string, string> = {
  A1: "Local Monitor",
  A2: "Secondary Monitor",
  B1: "Virtual Mic Out",
  B2: "OBS / Recording",
};

const FADER_TICKS: Array<{ label: string; pct: number; isUnity?: boolean }> = [
  { label: "+12", pct: 0 },
  { label: "0", pct: ((12 - 0) / 72) * 100, isUnity: true },
  { label: "-12", pct: ((12 - -12) / 72) * 100 },
  { label: "-30", pct: ((12 - -30) / 72) * 100 },
  { label: "-∞", pct: 100 },
];

const FaderScale = ({
  height,
  compact = false,
}: {
  height: number;
  compact?: boolean;
}) => (
  <Box
    aria-hidden="true"
    sx={{
      position: "relative",
      width: compact ? 18 : 22,
      height: `${height}px`,
      flexShrink: 0,
      userSelect: "none",
    }}
  >
    {FADER_TICKS.map((tick) => (
      <Box
        key={tick.label}
        sx={{
          position: "absolute",
          right: 0,
          top: `${tick.pct}%`,
          transform: "translateY(-50%)",
          display: "flex",
          alignItems: "center",
          gap: "2px",
        }}
      >
        <Typography
          component="span"
          className="font-mono"
          sx={{
            fontSize: "0.52rem",
            lineHeight: 1,
            fontWeight: tick.isUnity ? 800 : 600,
            color: tick.isUnity ? "#93c5fd" : "#64748b",
            letterSpacing: "-0.02em",
          }}
        >
          {tick.label}
        </Typography>
        <Box
          sx={{
            width: tick.isUnity ? 5 : 3,
            height: "1px",
            bgcolor: tick.isUnity
              ? "rgba(147, 197, 253, 0.65)"
              : "rgba(148, 163, 184, 0.3)",
          }}
        />
      </Box>
    ))}
  </Box>
);

const COMPACT_SELECT_SX = {
  bgcolor: "#102544",
  color: "#f8fafc",
  fontSize: "0.7rem",
  borderRadius: "7px",
  height: 30,
  "& .MuiSelect-select": {
    py: 0.45,
    pl: 1,
    pr: "24px !important",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  "& .MuiSelect-icon": {
    right: 4,
    fontSize: 16,
    color: "#94a3b8",
  },
  "& .MuiOutlinedInput-notchedOutline": {
    borderColor: "rgba(147, 197, 253, 0.18)",
  },
  "&:hover .MuiOutlinedInput-notchedOutline": {
    borderColor: "rgba(147, 197, 253, 0.35)",
  },
  "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
    borderColor: DECK_COLORS.blueLight,
    borderWidth: "1px",
  },
} as const;

function getFaderSliderSx(accent: string, height: number) {
  return {
    height,
    px: "6px !important",
    "& .MuiSlider-rail": {
      width: 5,
      borderRadius: 999,
      bgcolor: DECK_COLORS.oled,
      border: "1px solid rgba(147, 197, 253, 0.14)",
      opacity: 1,
    },
    "& .MuiSlider-track": {
      width: 5,
      borderRadius: 999,
      border: "none",
      bgcolor: accent,
    },
    "& .MuiSlider-thumb": {
      width: 20,
      height: 10,
      borderRadius: "3px",
      bgcolor: accent,
      border: "1px solid rgba(7, 17, 34, 0.55)",
      boxShadow: `0 2px 6px rgba(0, 0, 0, 0.45), 0 0 0 1px ${alpha(accent, 0.25)}`,
      "&::after": {
        content: '""',
        position: "absolute",
        width: "auto",
        left: 3,
        right: 3,
        top: "50%",
        height: "1.5px",
        transform: "translateY(-50%)",
        bgcolor: "rgba(7, 17, 34, 0.72)",
        borderRadius: "1px",
      },
      "&:hover, &.Mui-focusVisible": {
        boxShadow: `0 0 0 5px ${alpha(accent, 0.22)}, 0 2px 6px rgba(0, 0, 0, 0.5)`,
      },
    },
  };
}

function getCompactHorizontalSliderSx(accent: string) {
  return {
    py: "5px !important",
    height: 4,
    "& .MuiSlider-rail": {
      height: 4,
      borderRadius: 999,
      bgcolor: DECK_COLORS.oled,
      border: "1px solid rgba(147, 197, 253, 0.14)",
      opacity: 1,
    },
    "& .MuiSlider-track": {
      height: 4,
      borderRadius: 999,
      border: "none",
      bgcolor: accent,
    },
    "& .MuiSlider-thumb": {
      width: 10,
      height: 14,
      borderRadius: "3px",
      bgcolor: accent,
      border: "1px solid rgba(7, 17, 34, 0.55)",
      boxShadow: `0 1px 4px rgba(0, 0, 0, 0.45), 0 0 0 1px ${alpha(accent, 0.25)}`,
      "&::after": {
        display: "none",
      },
      "&:hover, &.Mui-focusVisible": {
        boxShadow: `0 0 0 4px ${alpha(accent, 0.22)}, 0 1px 4px rgba(0, 0, 0, 0.5)`,
      },
    },
  };
}

const MiniSignalBar = ({
  leftDb,
  rightDb,
}: {
  leftDb: number;
  rightDb: number;
}) => {
  const peakDb = Math.max(leftDb, rightDb);
  const pct =
    !Number.isFinite(peakDb) || peakDb <= -60
      ? 0
      : Math.min(100, Math.max(0, ((peakDb + 60) / 60) * 100));

  return (
    <Box
      aria-hidden="true"
      sx={{
        width: "100%",
        height: 3,
        borderRadius: 999,
        bgcolor: DECK_COLORS.oled,
        overflow: "hidden",
      }}
    >
      <Box
        sx={{
          height: "100%",
          width: `${pct}%`,
          borderRadius: 999,
          background:
            "linear-gradient(90deg, #22c55e 0%, #4ade80 62%, #ffd43b 82%, #f43f5e 100%)",
          transition: "width 65ms linear",
        }}
      />
    </Box>
  );
};

function getBayTogglePillSx(active: boolean) {
  return {
    height: 20,
    px: 0.75,
    borderRadius: "6px",
    fontSize: "0.6rem",
    fontWeight: 700,
    gap: 0.4,
    display: "inline-flex",
    alignItems: "center",
    whiteSpace: "nowrap",
    transition: "all 120ms ease",
    color: active ? "#dbeafe" : "#7c98be",
    bgcolor: active
      ? "rgba(41, 121, 255, 0.22)"
      : "rgba(16, 37, 68, 0.65)",
    border: `1px solid ${
      active ? "rgba(96, 165, 250, 0.45)" : "rgba(147, 197, 253, 0.14)"
    }`,
    "&:hover": {
      color: "#f8fafc",
      borderColor: active
        ? "rgba(96, 165, 250, 0.65)"
        : "rgba(147, 197, 253, 0.3)",
    },
  };
}

function formatGainDb(db: number): string {
  if (db <= -60) return "-inf";
  if (Math.abs(db) < 0.05) return "0.0 dB";
  return `${db > 0 ? "+" : ""}${db.toFixed(1)} dB`;
}

const Mixer = () => {
  const mixer = useSelector(selectMixer, shallowEqual);
  const midi = useSelector(selectMidi, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);
  const dashboard = useSelector(selectDashboard, shallowEqual);
  const settings = useSelector(selectSettings, shallowEqual);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const [meters, setMeters] = useState<{
    strips: Record<string, MeterLevel>;
    buses: Record<string, MeterLevel>;
  }>({ strips: {}, buses: {} });
  const [mixerError, setMixerError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [virtualPanelOpen, setVirtualPanelOpen] = useState(false);
  const [virtualStatus, setVirtualStatus] = useState<VirtualDriverStatus | null>(null);
  const [installerStatus, setInstallerStatus] =
    useState<VirtualDriverInstallerStatus | null>(null);
  const [driverActionBusy, setDriverActionBusy] = useState(false);
  const [driverActionResult, setDriverActionResult] =
    useState<VirtualDriverActionResult | null>(null);
  const [routeAppPid, setRouteAppPid] = useState<string>("");
  const [routeDeviceName, setRouteDeviceName] = useState<string>("");
  const [routeMessage, setRouteMessage] = useState<string | null>(null);
  const collapsedStrips = mixer.collapsedStrips ?? {};
  const collapsedBuses = mixer.collapsedBuses ?? {};
  const showInputFaders = mixer.showInputFaders ?? true;
  const showOutputFaders = mixer.showOutputFaders ?? true;
  const midiMappings = midi?.mappings ?? {};
  const hotkeyMappings = midi?.hotkeys ?? {};
  const midiEnabled = midi?.enabled ?? true;
  const midiAdvancedMode = midi?.advancedMode ?? false;
  const {
    midiMapMode,
    learningTargetKey,
    openMidiMapMode,
    startLearnForTarget,
    cancelLearn,
  } = useMidiLearn();

  const throttleTimerRef = useRef<number | null>(null);
  const pendingStateRef = useRef<MixerState | null>(null);

  const inputDevices = useMemo(
    () =>
      ducks.audioDevices.filter(
        (d) =>
          d.io === "INPUT" &&
          (d.type === "Windows Audio" || d.type.toUpperCase().includes("ASIO"))
      ),
    [ducks.audioDevices]
  );

  const ducksDriverInstalled = Boolean(
    virtualStatus?.driverInstalled || installerStatus?.driverInstalled
  );

  const fallbackInputDevices = useMemo(() => {
    const base =
      inputDevices.length > 0
        ? inputDevices
        : ducks.audioDevices.filter((d) => d.io === "INPUT");
    if (!ducksDriverInstalled) return base;
    const virtualItems = DUCKS_VIRTUAL_INPUT_ENDPOINTS.map((name) => ({
      type: DUCKS_VIRTUAL_DEVICE_TYPE,
      name,
      io: "INPUT" as const,
      bufferSize: 480,
      sampleRate: 48000,
    }));
    const existingNames = new Set(base.map((d) => d.name.toLowerCase()));
    return [
      ...virtualItems,
      ...base.filter((d) => !existingNames.has(d.name.toLowerCase()) || !DUCKS_VIRTUAL_INPUT_ENDPOINTS.some((v) => v.toLowerCase() === d.name.toLowerCase())),
    ];
  }, [ducks.audioDevices, ducksDriverInstalled, inputDevices]);

  const outputDevices = useMemo(
    () =>
      ducks.audioDevices.filter(
        (d) =>
          d.io === "OUTPUT" &&
          (d.type === "Windows Audio" || d.type.toUpperCase().includes("ASIO"))
      ),
    [ducks.audioDevices]
  );

  const fallbackOutputDevices = useMemo(() => {
    const base =
      outputDevices.length > 0
        ? outputDevices
        : ducks.audioDevices.filter((d) => d.io === "OUTPUT");
    if (!ducksDriverInstalled) return base;
    const virtualItems = DUCKS_VIRTUAL_OUTPUT_ENDPOINTS.map((name) => ({
      type: DUCKS_VIRTUAL_DEVICE_TYPE,
      name,
      io: "OUTPUT" as const,
      bufferSize: 480,
      sampleRate: 48000,
    }));
    return [
      ...virtualItems,
      ...base.filter((d) => !DUCKS_VIRTUAL_OUTPUT_ENDPOINTS.some((v) => v.toLowerCase() === d.name.toLowerCase())),
    ];
  }, [ducks.audioDevices, ducksDriverInstalled, outputDevices]);

  const fxOptions = useMemo(() => {
    const map = new Map<string, { id: string; label: string; isPreset: boolean }>();
    for (const preset of STARTER_PRESETS) {
      map.set(preset.graph.id, {
        id: preset.graph.id,
        label: `${preset.name} (Preset)`,
        isPreset: true,
      });
    }
    for (const graph of dashboard.graphs) {
      if (!map.has(graph.id)) {
        map.set(graph.id, { id: graph.id, label: graph.id, isPreset: false });
      }
    }
    return Array.from(map.values());
  }, [dashboard.graphs]);

  const uploadedGraphSignaturesRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    if (!ducks.isRunning) {
      uploadedGraphSignaturesRef.current.clear();
    }
  }, [ducks.isRunning]);

  const ensureGraphsUploaded = useCallback(
    async (strips: MixerStripConfig[]) => {
      if (!ducks.isRunning) return;
      const neededIds = new Set(
        strips.map((s) => s.graphId).filter((id) => Boolean(id))
      );
      for (const id of neededIds) {
        const graph =
          dashboard.graphs.find((g) => g.id === id) ??
          STARTER_PRESETS.find((p) => p.graph.id === id)?.graph;
        if (graph) {
          const sig = JSON.stringify(graph);
          if (uploadedGraphSignaturesRef.current.get(id) === sig) {
            continue;
          }
          await services.audio.CreateGraph({ graph });
          uploadedGraphSignaturesRef.current.set(id, sig);
        }
      }
    },
    [dashboard.graphs, ducks.isRunning]
  );

  const pushMixerState = useCallback(
    async (nextState: MixerState, refreshDeviceInfo = true) => {
      setMixerError(null);
      try {
        if (nextState.enabled && ducks.isRunning) {
          await ensureGraphsUploaded(nextState.strips);
        }
        const res = await services.audio.SetMixerState({ state: nextState });
        if (res?.error?.reason) {
          setMixerError(res.error.reason);
        } else if (refreshDeviceInfo) {
          // Refresh CurrentAudioDevice so Settings -> Audio & Devices and SpectrumAnalyzer
          // reflect the active Studio Mixer ASIO sample rate (e.g. 48000 Hz) & buffer size.
          try {
            const devRes = await services.audio.CurrentAudioDevice();
            if (devRes?.device) {
              dispatch(setAudioDevice(devRes.device));
            }
          } catch {
            // Ignore when no audio device is active yet.
          }
        }
      } catch (err) {
        setMixerError(`Failed to update mixer: ${String(err)}`);
      }
    },
    [dispatch, ducks.isRunning, ensureGraphsUploaded]
  );

  const schedulePushMixerState = useCallback(
    (nextState: MixerState, immediate = false) => {
      if (!ducks.isRunning) {
        return;
      }
      if (immediate) {
        if (throttleTimerRef.current !== null) {
          window.clearTimeout(throttleTimerRef.current);
          throttleTimerRef.current = null;
        }
        pendingStateRef.current = null;
        void pushMixerState(nextState, true);
        return;
      }
      pendingStateRef.current = nextState;
      if (throttleTimerRef.current !== null) {
        return;
      }
      throttleTimerRef.current = window.setTimeout(() => {
        throttleTimerRef.current = null;
        const latest = pendingStateRef.current;
        pendingStateRef.current = null;
        if (latest) {
          void pushMixerState(latest, false);
        }
      }, 35);
    },
    [ducks.isRunning, pushMixerState]
  );

  useEffect(() => {
    return () => {
      if (throttleTimerRef.current !== null) {
        window.clearTimeout(throttleTimerRef.current);
      }
    };
  }, []);

  const refreshInstallerStatus = useCallback(async () => {
    if (!window.ducksApi?.virtualDriver?.getStatus) return;
    try {
      const status = await window.ducksApi.virtualDriver.getStatus();
      setInstallerStatus(status);
    } catch {
      // Optional native installer status check.
    }
  }, []);

  useEffect(() => {
    void refreshInstallerStatus();
  }, [refreshInstallerStatus]);

  const refreshDevicesAndApps = useCallback(async () => {
    if (!ducks.isRunning) return;
    setIsRefreshing(true);
    setMixerError(null);
    try {
      const [devRes, appRes] = await Promise.all([
        services.audio.ListAudioDevices(),
        services.audio.ListAudioApps(),
      ]);
      dispatch(setAudioDevices(devRes.devices ?? []));
      dispatch(setRunningApps(appRes.apps ?? []));
      try {
        const vStatus = await services.audio.GetVirtualDriverStatus();
        setVirtualStatus(vStatus);
      } catch {
        // Optional virtual driver status check.
      }
      await refreshInstallerStatus();
    } catch (err) {
      setMixerError(`Failed to refresh devices/apps: ${String(err)}`);
    } finally {
      setIsRefreshing(false);
    }
  }, [dispatch, ducks.isRunning, refreshInstallerStatus]);

  useEffect(() => {
    if (ducks.isRunning) {
      void refreshDevicesAndApps();
    }
  }, [ducks.isRunning, refreshDevicesAndApps]);

  useEffect(() => {
    if (!ducks.isRunning || !mixer.enabled) {
      services.audio.StreamMixerMetersStop();
      soundboardEngine.setNativeSyncActive(false);
      return;
    }
    soundboardEngine.setNativeSyncActive(true);
    services.audio.registerMixerMeterCallbacks({
      onData: (data) => {
        const nextStrips: Record<string, MeterLevel> = {};
        const nextBuses: Record<string, MeterLevel> = {};
        for (const m of data.strips ?? []) {
          nextStrips[m.id] = m;
        }
        for (const m of data.buses ?? []) {
          nextBuses[m.id] = m;
        }
        setMeters({ strips: nextStrips, buses: nextBuses });
        if (data.activeClips !== undefined) {
          soundboardEngine.syncNativePlayingClips(data.activeClips);
        }
      },
      onError: () => {
        // Ignore stream cancellation noise on unmount/toggle.
      },
    });
    services.audio.StreamMixerMeters();
    return () => {
      services.audio.StreamMixerMetersStop();
      soundboardEngine.setNativeSyncActive(false);
    };
  }, [ducks.isRunning, mixer.enabled]);

  const buildNextState = (
    strips: MixerStripConfig[] = mixer.strips,
    buses: MixerBusConfig[] = mixer.buses,
    enabled: boolean = mixer.enabled
  ): MixerState => ({
    enabled,
    strips,
    buses,
  });

  const handleToggleEnabled = (nextEnabled: boolean) => {
    dispatch(setMixerEnabled(nextEnabled));
    if (nextEnabled && !ducks.isRunning && window.ducksApi?.process) {
      services.processRunner.setExecConfig(
        settings.ducks.exe,
        settings.ducks.configPath
      );
      services.processRunner.start();
      return;
    }
    if (ducks.isRunning) {
      void pushMixerState(buildNextState(mixer.strips, mixer.buses, nextEnabled));
    }
  };

  const handlePatchStrip = (
    id: string,
    patch: Partial<MixerStripConfig>,
    immediate = true
  ) => {
    if (midiMapMode) {
      const strip = mixer.strips.find((s) => s.id === id);
      const name = strip?.name ?? id;
      if ("muted" in patch) {
        startLearnForTarget(
          { kind: "mixer.strip.mute", stripId: id, label: `${name} · Mute` },
          "trigger"
        );
        return;
      }
      if ("solo" in patch) {
        startLearnForTarget(
          { kind: "mixer.strip.solo", stripId: id, label: `${name} · Solo` },
          "trigger"
        );
        return;
      }
      if ("mono" in patch) {
        startLearnForTarget(
          { kind: "mixer.strip.mono", stripId: id, label: `${name} · Mono` },
          "trigger"
        );
        return;
      }
      if ("fxBypass" in patch) {
        startLearnForTarget(
          {
            kind: "mixer.strip.fxBypass",
            stripId: id,
            label: `${name} · FX Bypass`,
          },
          "trigger"
        );
        return;
      }
    }
    dispatch(updateMixerStrip({ id, patch }));
    const nextStrips = mixer.strips.map((s) =>
      s.id === id ? { ...s, ...patch } : s
    );
    schedulePushMixerState(buildNextState(nextStrips), immediate);
  };

  const handleToggleRoute = (stripId: string, busId: string) => {
    if (midiMapMode) {
      const strip = mixer.strips.find((s) => s.id === stripId);
      const name = strip?.name ?? stripId;
      startLearnForTarget(
        {
          kind: "mixer.strip.route",
          stripId,
          busId,
          label: `${name} · Send ${busId}`,
        },
        "trigger"
      );
      return;
    }
    dispatch(toggleStripRoute({ stripId, busId }));
    const nextStrips = mixer.strips.map((s) => {
      if (s.id !== stripId) return s;
      const has = s.routes.includes(busId);
      return {
        ...s,
        routes: has
          ? s.routes.filter((r) => r !== busId)
          : [...s.routes, busId],
      };
    });
    schedulePushMixerState(buildNextState(nextStrips), true);
  };

  const handleSelectFxChain = (strip: MixerStripConfig, graphId: string) => {
    // Built-in starter presets are uploaded directly to the audio engine without
    // polluting or overwriting user-saved graphs in dashboard.graphs.
    handlePatchStrip(strip.id, { graphId }, true);
  };

  const handleEditStripGraph = (graphId: string) => {
    const starter = STARTER_PRESETS.find((p) => p.graph.id === graphId);
    const graph =
      starter?.graph ?? dashboard.graphs.find((g) => g.id === graphId);
    if (!graph) return;
    dispatch(setEditGraph(protoToGraph(graph)));
    dispatch(setOwnedGraphName(starter ? starter.name : graph.id));
    navigate("/graph");
  };

  const handlePatchBus = (
    id: string,
    patch: Partial<MixerBusConfig>,
    immediate = true
  ) => {
    if (midiMapMode && "muted" in patch) {
      const bus = mixer.buses.find((b) => b.id === id);
      const label = bus ? `${bus.id} ${bus.name} · Mute` : `${id} · Mute`;
      startLearnForTarget(
        { kind: "mixer.bus.mute", busId: id, label },
        "trigger"
      );
      return;
    }
    dispatch(updateMixerBus({ id, patch }));
    const nextBuses = mixer.buses.map((b) =>
      b.id === id ? { ...b, ...patch } : b
    );
    schedulePushMixerState(buildNextState(mixer.strips, nextBuses), immediate);
  };

  const handleAddStrip = () => {
    if (mixer.strips.length >= 8) return;
    const num = mixer.strips.length + 1;
    const newStrip: MixerStripConfig = {
      id: `strip-${Date.now()}-${num}`,
      name: `Input ${num}`,
      sourceKind: "MIXER_SOURCE_DEVICE",
      deviceType: "Windows Audio",
      deviceName: "",
      appPid: 0,
      appName: "",
      gainDb: 0,
      muted: false,
      solo: false,
      mono: false,
      routes: ["A1"],
      graphId: "",
      fxBypass: false,
    };
    dispatch(addMixerStrip(newStrip));
    schedulePushMixerState(
      buildNextState([...mixer.strips, newStrip]),
      true
    );
  };

  const handleRemoveStrip = (stripId: string) => {
    if (mixer.strips.length <= 1) return;
    dispatch(removeMixerStrip(stripId));
    dispatch(removeMidiMappingsForStrip(stripId));
    schedulePushMixerState(
      buildNextState(mixer.strips.filter((s) => s.id !== stripId)),
      true
    );
  };

  const allInputsCollapsed =
    mixer.strips.length > 0 &&
    mixer.strips.every((s) => Boolean(collapsedStrips[s.id]));
  const allBusesCollapsed =
    mixer.buses.length > 0 &&
    mixer.buses.every((b) => Boolean(collapsedBuses[b.id]));

  const handleToggleStripCollapsed = (id: string) => {
    dispatch(toggleStripCollapsed(id));
  };

  const handleToggleBusCollapsed = (id: string) => {
    dispatch(toggleBusCollapsed(id));
  };

  const handleToggleAllInputsCollapsed = () => {
    dispatch(setAllStripsCollapsed(!allInputsCollapsed));
  };

  const handleToggleAllBusesCollapsed = () => {
    dispatch(setAllBusesCollapsed(!allBusesCollapsed));
  };

  const getMidiTriggerOutlineSx = (target: MidiTarget) => {
    if (!midiMapMode) {
      return {};
    }
    const targetKey = getMidiTargetKey(target);
    const isLearning = learningTargetKey === targetKey;
    const mapping = midiMappings[targetKey];
    const hotkey = hotkeyMappings[targetKey];
    if (isLearning) {
      return {
        outline: `2px solid ${DECK_COLORS.yellowLight}`,
        outlineOffset: "1px",
        boxShadow: `0 0 10px ${alpha(DECK_COLORS.yellow, 0.7)}`,
      };
    }
    if (mapping) {
      const active = midiEnabled && mapping.enabled !== false;
      return {
        outline: `1.5px solid ${active ? "#22d3ee" : "#94a3b8"}`,
        outlineOffset: "1px",
      };
    }
    if (hotkey) {
      const active = midiEnabled && hotkey.enabled !== false;
      return {
        outline: `1.5px solid ${active ? DECK_COLORS.yellowLight : "#94a3b8"}`,
        outlineOffset: "1px",
      };
    }
    return {
      outline: "1px dashed rgba(34, 211, 238, 0.65)",
      outlineOffset: "1px",
    };
  };

  const getTriggerTooltipTitle = (base: string, target: MidiTarget): string => {
    const key = getMidiTargetKey(target);
    const parts: string[] = [];
    const hk = hotkeyMappings[key];
    if (hk) {
      const modeLabel = hk.triggerMode === "hold" ? " · Hold" : "";
      parts.push(`Key: ${formatHotkeyLabel(hk.binding)}${modeLabel}`);
    }
    const mm = midiMappings[key];
    if (mm) {
      const modeLabel = mm.triggerMode === "hold" ? " · Hold" : "";
      parts.push(`MIDI: ${formatMidiInputFriendly(mm)}${modeLabel}`);
    }
    if (parts.length === 0) {
      return midiMapMode ? `${base} — click to bind key or MIDI` : base;
    }
    return `${base} (${parts.join(" | ")})`;
  };

  const renderMidiControl = (
    target: MidiTarget,
    targetLabel: string,
    compact = false
  ) => {
    const targetKey = getMidiTargetKey(target);
    const mapping = midiMappings[targetKey];
    const isLearning = learningTargetKey === targetKey;

    if (!midiMapMode) {
      if (!mapping) {
        return null;
      }
      const rangeLabel = `${mapping.minValue}..${
        mapping.maxValue > 0 ? `+${mapping.maxValue}` : mapping.maxValue
      } dB`;
      const isActive = midiEnabled && mapping.enabled !== false;
      const chipLabel = midiAdvancedMode
        ? formatMidiControlCode(mapping)
        : formatMidiInputFriendly(mapping);
      return (
        <Tooltip
          title={`${formatMidiInputFriendly(mapping)} (${formatMidiControlCode(
            mapping
          )}, ${rangeLabel})${isActive ? "" : " (Disabled)"} — click to edit`}
          placement="top"
        >
          <ButtonBase
            onClick={openMidiMapMode}
            sx={{
              height: 16,
              maxWidth: "100%",
              alignSelf: compact ? "center" : "flex-start",
              px: 0.65,
              borderRadius: "4px",
              fontSize: "0.54rem",
              fontWeight: 800,
              letterSpacing: "0.03em",
              color: isActive ? "#67e8f9" : "#94a3b8",
              bgcolor: isActive
                ? "rgba(6, 182, 212, 0.14)"
                : "rgba(100, 116, 139, 0.16)",
              border: `1px solid ${
                isActive
                  ? "rgba(34, 211, 238, 0.35)"
                  : "rgba(148, 163, 184, 0.25)"
              }`,
              opacity: isActive ? 1 : 0.65,
              lineHeight: 1,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {chipLabel}
          </ButtonBase>
        </Tooltip>
      );
    }

    if (isLearning) {
      return (
        <ButtonBase
          data-testid={`midi-bind-${targetKey}`}
          onClick={() => startLearnForTarget(target, "continuous")}
          sx={{
            height: 20,
            width: "100%",
            px: 0.5,
            borderRadius: "5px",
            fontSize: "0.56rem",
            fontWeight: 800,
            letterSpacing: "0.03em",
            color: "#071122",
            bgcolor: DECK_COLORS.yellow,
            border: `1px solid ${DECK_COLORS.yellowLight}`,
            boxShadow: `0 0 8px ${alpha(DECK_COLORS.yellow, 0.45)}`,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {compact ? "Move..." : "Move slider..."}
        </ButtonBase>
      );
    }

    if (!mapping) {
      return (
        <Tooltip title={`Assign hardware MIDI slider to ${targetLabel}`} placement="top">
          <ButtonBase
            data-testid={`midi-bind-${targetKey}`}
            onClick={() => startLearnForTarget(target, "continuous")}
            sx={{
              height: 20,
              width: "100%",
              px: 0.5,
              borderRadius: "5px",
              fontSize: "0.56rem",
              fontWeight: 800,
              letterSpacing: "0.03em",
              color: "#93c5fd",
              bgcolor: "rgba(41, 121, 255, 0.14)",
              border: "1px dashed rgba(96, 165, 250, 0.55)",
              whiteSpace: "nowrap",
              "&:hover": {
                bgcolor: "rgba(41, 121, 255, 0.28)",
                color: "#f8fafc",
              },
            }}
          >
            {compact ? "Bind" : "Bind MIDI"}
          </ButtonBase>
        </Tooltip>
      );
    }

    const boundLabel = midiAdvancedMode
      ? formatMidiControlCode(mapping)
      : formatMidiInputFriendly(mapping);

    return (
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.35,
          width: "100%",
          minWidth: 0,
        }}
      >
        <Tooltip
          title={`${formatMidiInputFriendly(mapping)} (${formatMidiControlCode(
            mapping
          )}) — click to re-learn`}
          placement="top"
        >
          <ButtonBase
            data-testid={`midi-bind-${targetKey}`}
            onClick={() => startLearnForTarget(target, "continuous")}
            sx={{
              height: 20,
              flexGrow: 1,
              minWidth: 0,
              px: 0.45,
              borderRadius: "5px",
              fontSize: "0.54rem",
              fontWeight: 800,
              color: "#67e8f9",
              bgcolor: "rgba(6, 182, 212, 0.18)",
              border: "1px solid rgba(34, 211, 238, 0.42)",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {boundLabel}
          </ButtonBase>
        </Tooltip>
        {!compact && midiAdvancedMode && (
          <Tooltip title="Toggle max volume: 0 dB unity vs +12 dB boost" placement="top">
            <ButtonBase
              data-testid={`midi-maxdb-${targetKey}`}
              onClick={() =>
                dispatch(
                  updateMidiMapping({
                    key: targetKey,
                    patch: { maxValue: mapping.maxValue > 0 ? 0 : 12 },
                  })
                )
              }
              sx={{
                height: 20,
                px: 0.45,
                flexShrink: 0,
                borderRadius: "5px",
                fontSize: "0.52rem",
                fontWeight: 800,
                color:
                  mapping.maxValue > 0 ? DECK_COLORS.yellowLight : "#cbd5e1",
                bgcolor: "#102544",
                border: `1px solid ${
                  mapping.maxValue > 0
                    ? "rgba(255, 212, 59, 0.45)"
                    : "rgba(147, 197, 253, 0.2)"
                }`,
                whiteSpace: "nowrap",
              }}
            >
              {mapping.maxValue > 0 ? "+12" : "0dB"}
            </ButtonBase>
          </Tooltip>
        )}
        <Tooltip title="Clear MIDI binding" placement="top">
          <IconButton
            size="small"
            data-testid={`midi-clear-${targetKey}`}
            aria-label={`Clear MIDI binding for ${targetLabel}`}
            onClick={() => {
              if (learningTargetKey === targetKey) {
                cancelLearn();
              }
              dispatch(removeMidiMapping(targetKey));
            }}
            sx={{
              width: 18,
              height: 18,
              p: 0,
              flexShrink: 0,
              borderRadius: "4px",
              color: "#94a3b8",
              bgcolor: "#102544",
              border: "1px solid rgba(147, 197, 253, 0.16)",
              "&:hover": {
                color: DECK_COLORS.red,
                borderColor: "rgba(244, 63, 94, 0.45)",
              },
            }}
          >
            <CloseRoundedIcon sx={{ fontSize: 12 }} />
          </IconButton>
        </Tooltip>
      </Box>
    );
  };

  const mixerLive = ducks.isRunning && mixer.enabled;

  return (
    <Box
      data-testid="mixer-page"
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 1.5,
        px: { xs: 1.5, md: 2 },
        py: 1.5,
        minHeight: "100%",
        boxSizing: "border-box",
      }}
    >
      {/* Header Bar */}
      <Paper
        elevation={0}
        sx={{
          px: 2,
          py: 1,
          borderRadius: "12px",
          bgcolor: "#1d3f73",
          border: `1px solid ${DECK_COLORS.border}`,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1.25,
          backgroundImage: "none",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
          <TuneRoundedIcon sx={{ color: DECK_COLORS.yellow, fontSize: 20 }} />
          <Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Typography
                variant="h6"
                sx={{
                  color: "#f8fafc",
                  fontWeight: 800,
                  fontSize: "1.02rem",
                  lineHeight: 1.2,
                }}
              >
                Studio Mixer
              </Typography>
              <Chip
                size="small"
                label={mixerLive ? "MIXER LIVE" : "STANDBY"}
                sx={{
                  height: 19,
                  fontSize: "0.6rem",
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  bgcolor: mixerLive
                    ? "rgba(34, 197, 94, 0.16)"
                    : "rgba(100, 116, 139, 0.18)",
                  color: mixerLive ? DECK_COLORS.ledGreen : "#cbd5e1",
                  border: `1px solid ${
                    mixerLive
                      ? "rgba(34, 197, 94, 0.4)"
                      : "rgba(148, 163, 184, 0.25)"
                  }`,
                }}
              />
            </Box>
            <Typography
              variant="caption"
              sx={{ color: "#b6cbe6", fontSize: "0.72rem", display: "block" }}
            >
              Multi-input routing, per-app capture, strip DSP &amp; A1/A2/B1/B2 buses
            </Typography>
          </Box>
        </Box>

        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
          <Tooltip title="Refresh audio devices & running apps">
            <span>
              <Button
                size="small"
                variant="outlined"
                startIcon={<RefreshRoundedIcon sx={{ fontSize: 16 }} />}
                onClick={() => void refreshDevicesAndApps()}
                disabled={isRefreshing || !ducks.isRunning}
                sx={{
                  textTransform: "none",
                  fontWeight: 700,
                  fontSize: "0.76rem",
                  py: 0.45,
                  px: 1.25,
                  borderRadius: "8px",
                  borderColor: "rgba(147, 197, 253, 0.28)",
                  color: "#dbeafe",
                }}
              >
                Refresh
              </Button>
            </span>
          </Tooltip>
          <Tooltip title={`Add input channel (${mixer.strips.length}/8 strips)`}>
            <span>
              <Button
                size="small"
                variant="outlined"
                startIcon={<AddRoundedIcon sx={{ fontSize: 16 }} />}
                onClick={handleAddStrip}
                disabled={mixer.strips.length >= 8}
                data-testid="mixer-add-strip"
                sx={{
                  textTransform: "none",
                  fontWeight: 700,
                  fontSize: "0.76rem",
                  py: 0.45,
                  px: 1.25,
                  borderRadius: "8px",
                  borderColor: "rgba(255, 212, 59, 0.35)",
                  color: DECK_COLORS.yellowLight,
                }}
              >
                Add Strip
              </Button>
            </span>
          </Tooltip>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 0.65,
              pl: 1.25,
              pr: 0.75,
              py: 0.25,
              borderRadius: "999px",
              bgcolor: "#102544",
              border: `1px solid ${
                mixer.enabled
                  ? "rgba(34, 197, 94, 0.45)"
                  : "rgba(147, 197, 253, 0.2)"
              }`,
            }}
          >
            <Typography
              variant="caption"
              sx={{
                fontWeight: 800,
                fontSize: "0.66rem",
                color: mixer.enabled ? DECK_COLORS.ledGreen : "#cbd5e1",
                letterSpacing: "0.05em",
              }}
            >
              ENABLE MIXER
            </Typography>
            <Switch
              size="small"
              checked={mixer.enabled}
              onChange={(_e, checked) => handleToggleEnabled(checked)}
              inputProps={{ "aria-label": "Enable Mixer" }}
              data-testid="mixer-enable-switch"
              sx={{
                "& .MuiSwitch-switchBase.Mui-checked": {
                  color: DECK_COLORS.ledGreen,
                },
                "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                  backgroundColor: DECK_COLORS.green,
                },
              }}
            />
          </Box>
        </Box>
      </Paper>

      {mixerError && (
        <Alert
          severity="warning"
          onClose={() => setMixerError(null)}
          sx={{
            borderRadius: "10px",
            bgcolor: "rgba(245, 158, 11, 0.14)",
            color: "#fde68a",
            border: "1px solid rgba(251, 191, 36, 0.35)",
          }}
        >
          {mixerError}
        </Alert>
      )}


      {/* Main Mixer Console: Input Channels Bay + Master Outputs Bay */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1fr) auto" },
          gap: 1.5,
          alignContent: "start",
          alignItems: showInputFaders && showOutputFaders ? "stretch" : "start",
        }}
      >
        {/* Input Channels Bay */}
        <Box
          sx={{
            bgcolor: "rgba(11, 27, 52, 0.42)",
            borderRadius: "14px",
            border: "1px solid rgba(147, 197, 253, 0.14)",
            p: 1,
            display: "flex",
            flexDirection: "column",
            gap: 0.75,
            minWidth: 0,
          }}
        >
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              px: 0.5,
              minHeight: 18,
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
              <Typography
                variant="caption"
                sx={{
                  fontSize: "0.62rem",
                  fontWeight: 800,
                  letterSpacing: "0.1em",
                  color: "#93c5fd",
                }}
              >
                INPUT CHANNELS
              </Typography>
              <Chip
                size="small"
                label={`${mixer.strips.length}/8`}
                sx={{
                  height: 16,
                  fontSize: "0.58rem",
                  fontWeight: 800,
                  bgcolor: "rgba(96, 165, 250, 0.14)",
                  color: "#bfdbfe",
                  border: "1px solid rgba(147, 197, 253, 0.2)",
                  "& .MuiChip-label": { px: 0.75 },
                }}
              />
            </Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.65 }}>
              <Tooltip
                title={
                  showInputFaders
                    ? "Hide input faders & meters"
                    : "Show input faders & meters"
                }
              >
                <ButtonBase
                  data-testid="toggle-input-faders"
                  aria-pressed={showInputFaders}
                  onClick={() => dispatch(setShowInputFaders(!showInputFaders))}
                  sx={getBayTogglePillSx(showInputFaders)}
                >
                  <EqualizerRoundedIcon sx={{ fontSize: 12 }} />
                  Faders
                </ButtonBase>
              </Tooltip>
              <Tooltip
                title={
                  allInputsCollapsed
                    ? "Expand all input strips"
                    : "Minimize all input strips"
                }
              >
                <ButtonBase
                  data-testid="toggle-collapse-all-inputs"
                  aria-pressed={allInputsCollapsed}
                  aria-label={
                    allInputsCollapsed
                      ? "Expand all input strips"
                      : "Minimize all input strips"
                  }
                  onClick={handleToggleAllInputsCollapsed}
                  sx={getBayTogglePillSx(allInputsCollapsed)}
                >
                  {allInputsCollapsed ? (
                    <UnfoldMoreRoundedIcon
                      sx={{ fontSize: 12, transform: "rotate(90deg)" }}
                    />
                  ) : (
                    <UnfoldLessRoundedIcon
                      sx={{ fontSize: 12, transform: "rotate(90deg)" }}
                    />
                  )}
                  Slim
                </ButtonBase>
              </Tooltip>
            </Box>
          </Box>

          <Box
            sx={{
              display: "flex",
              gap: 1,
              overflowX: "auto",
              alignItems: "stretch",
              flexGrow: 1,
              pb: 0.25,
            }}
          >
            {mixer.strips.map((strip) => {
              const meter = meters.strips[strip.id] ?? {
                id: strip.id,
                peakLeftDb: -100,
                peakRightDb: -100,
                active: false,
              };
              const selectedFxLabel =
                fxOptions.find((opt) => opt.id === strip.graphId)?.label ??
                strip.graphId;
              const selectedApp = mixer.runningApps.find(
                (a) => a.pid === strip.appPid
              );
              const isCollapsed = Boolean(collapsedStrips[strip.id]);

              if (isCollapsed) {
                const sourceIcon =
                  strip.sourceKind === "MIXER_SOURCE_SOUNDBOARD" ? (
                    <LibraryMusicRoundedIcon
                      sx={{ fontSize: 12, color: DECK_COLORS.yellowLight, flexShrink: 0 }}
                    />
                  ) : strip.sourceKind === "MIXER_SOURCE_APP" ? (
                    <AppsRoundedIcon
                      sx={{ fontSize: 12, color: "#60a5fa", flexShrink: 0 }}
                    />
                  ) : (
                    <MicRoundedIcon
                      sx={{ fontSize: 12, color: "#93c5fd", flexShrink: 0 }}
                    />
                  );
                const sourceSummary =
                  strip.sourceKind === "MIXER_SOURCE_SOUNDBOARD"
                    ? "Sounds"
                    : strip.sourceKind === "MIXER_SOURCE_APP"
                    ? selectedApp?.displayName || strip.appName || "No App"
                    : strip.deviceName || "No Dev";
                const sourceTooltip =
                  strip.sourceKind === "MIXER_SOURCE_SOUNDBOARD"
                    ? "Soundboard Bus — clips played in Sounds route here live"
                    : strip.sourceKind === "MIXER_SOURCE_APP"
                    ? selectedApp
                      ? `App: ${selectedApp.displayName} (${selectedApp.processName})`
                      : "App: None selected"
                    : strip.deviceName
                    ? `Device: ${strip.deviceName}`
                    : "Device: None selected";

                return (
                  <Paper
                    key={strip.id}
                    elevation={0}
                    data-testid={`mixer-strip-${strip.id}`}
                    sx={{
                      width: 96,
                      flex: "0 0 96px",
                      px: 0.75,
                      py: 1.15,
                      borderRadius: "12px",
                      bgcolor: "#1d3f73",
                      border: `1px solid ${
                        strip.solo
                          ? DECK_COLORS.yellow
                          : strip.muted
                          ? "rgba(244, 63, 94, 0.45)"
                          : DECK_COLORS.border
                      }`,
                      display: "flex",
                      flexDirection: "column",
                      gap: 0.7,
                      backgroundImage: "none",
                    }}
                  >
                    {/* Slim Header: Name + Expand */}
                    <Box
                      sx={{
                        height: 24,
                        display: "flex",
                        alignItems: "center",
                        gap: 0.25,
                      }}
                    >
                      <Tooltip title={strip.name} placement="top">
                        <Typography
                          noWrap
                          sx={{
                            flexGrow: 1,
                            minWidth: 0,
                            color: "#f8fafc",
                            fontWeight: 800,
                            fontSize: "0.74rem",
                            lineHeight: 1.2,
                          }}
                        >
                          {strip.name}
                        </Typography>
                      </Tooltip>
                      <Tooltip title="Expand strip controls">
                        <IconButton
                          size="small"
                          data-testid={`toggle-collapse-strip-${strip.id}`}
                          aria-label={`Expand ${strip.name}`}
                          onClick={() => handleToggleStripCollapsed(strip.id)}
                          sx={{
                            width: 18,
                            height: 18,
                            p: 0,
                            flexShrink: 0,
                            borderRadius: "4px",
                            color: "#93c5fd",
                            opacity: 0.8,
                            "&:hover": {
                              opacity: 1,
                              color: "#f8fafc",
                              bgcolor: "rgba(96, 165, 250, 0.16)",
                            },
                          }}
                        >
                          <UnfoldMoreRoundedIcon
                            sx={{ fontSize: 15, transform: "rotate(90deg)" }}
                          />
                        </IconButton>
                      </Tooltip>
                    </Box>

                    {/* Source Summary Pill */}
                    <Tooltip title={sourceTooltip} placement="top">
                      <Box
                        sx={{
                          height: 24,
                          px: 0.6,
                          borderRadius: "6px",
                          bgcolor: "#102544",
                          border: "1px solid rgba(147, 197, 253, 0.16)",
                          display: "flex",
                          alignItems: "center",
                          gap: 0.4,
                          minWidth: 0,
                        }}
                      >
                        {sourceIcon}
                        <Typography
                          variant="caption"
                          noWrap
                          sx={{
                            fontSize: "0.62rem",
                            fontWeight: 700,
                            color: "#cbd5e1",
                            minWidth: 0,
                          }}
                        >
                          {sourceSummary}
                        </Typography>
                      </Box>
                    </Tooltip>

                    {/* FX / Mono / Solo Status Row */}
                    <Box
                      sx={{
                        height: 20,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 0.35,
                        px: 0.15,
                      }}
                    >
                      {strip.graphId ? (
                        <Tooltip
                          title={getTriggerTooltipTitle(
                            `${selectedFxLabel} — click to toggle bypass`,
                            { kind: "mixer.strip.fxBypass", stripId: strip.id }
                          )}
                          placement="top"
                        >
                          <Chip
                            clickable
                            size="small"
                            label="FX"
                            onClick={() =>
                              handlePatchStrip(
                                strip.id,
                                { fxBypass: !strip.fxBypass },
                                true
                              )
                            }
                            sx={{
                              height: 18,
                              fontSize: "0.56rem",
                              fontWeight: 800,
                              bgcolor: strip.fxBypass
                                ? "rgba(245, 158, 11, 0.2)"
                                : "rgba(34, 197, 94, 0.16)",
                              color: strip.fxBypass
                                ? "#fcd34d"
                                : DECK_COLORS.ledGreen,
                              border: `1px solid ${
                                strip.fxBypass
                                  ? "rgba(245, 158, 11, 0.45)"
                                  : "rgba(34, 197, 94, 0.35)"
                              }`,
                              "& .MuiChip-label": { px: 0.6 },
                              ...getMidiTriggerOutlineSx({
                                kind: "mixer.strip.fxBypass",
                                stripId: strip.id,
                              }),
                            }}
                          />
                        </Tooltip>
                      ) : (
                        <Typography
                          variant="caption"
                          sx={{
                            fontSize: "0.58rem",
                            color: "#6b86ab",
                            lineHeight: 1,
                          }}
                        >
                          Direct
                        </Typography>
                      )}
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.25 }}>
                        {strip.mono && (
                          <Tooltip title="Mono active" placement="top">
                            <Box
                              sx={{
                                width: 16,
                                height: 16,
                                borderRadius: "4px",
                                bgcolor: "#60a5fa",
                                color: "#071122",
                                fontSize: "0.54rem",
                                fontWeight: 900,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                lineHeight: 1,
                              }}
                            >
                              M
                            </Box>
                          </Tooltip>
                        )}
                        {strip.solo && (
                          <Tooltip title="Solo active" placement="top">
                            <Box
                              sx={{
                                width: 16,
                                height: 16,
                                borderRadius: "4px",
                                bgcolor: DECK_COLORS.yellow,
                                color: "#071122",
                                fontSize: "0.54rem",
                                fontWeight: 900,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                lineHeight: 1,
                              }}
                            >
                              S
                            </Box>
                          </Tooltip>
                        )}
                      </Box>
                    </Box>

                    {/* Active Bus Route Micro-Grid */}
                    <Box
                      sx={{
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: 0.35,
                      }}
                    >
                      {mixer.buses.map((bus) => {
                        const active = strip.routes.includes(bus.id);
                        const isMonitor = bus.id.startsWith("A");
                        const litColor = isMonitor
                          ? DECK_COLORS.yellow
                          : DECK_COLORS.ledGreen;
                        return (
                          <Tooltip
                            key={bus.id}
                            title={getTriggerTooltipTitle(
                              `Route to ${bus.id} (${BUS_HINTS[bus.id] ?? bus.name})`,
                              {
                                kind: "mixer.strip.route",
                                stripId: strip.id,
                                busId: bus.id,
                              }
                            )}
                            placement="top"
                          >
                            <ButtonBase
                              data-testid={`route-${strip.id}-${bus.id}`}
                              onClick={() => handleToggleRoute(strip.id, bus.id)}
                              sx={{
                                height: 18,
                                borderRadius: "4px",
                                fontSize: "0.56rem",
                                fontWeight: 800,
                                letterSpacing: "0.04em",
                                color: active ? "#071122" : "#64748b",
                                bgcolor: active ? litColor : "#102544",
                                border: `1px solid ${
                                  active
                                    ? litColor
                                    : "rgba(147, 197, 253, 0.14)"
                                }`,
                                boxShadow: active
                                  ? `0 0 6px ${alpha(litColor, 0.38)}`
                                  : "none",
                                transition: "all 120ms ease",
                                ...getMidiTriggerOutlineSx({
                                  kind: "mixer.strip.route",
                                  stripId: strip.id,
                                  busId: bus.id,
                                }),
                              }}
                            >
                              {bus.id}
                            </ButtonBase>
                          </Tooltip>
                        );
                      })}
                    </Box>

                    {/* Gain & Meter Module (Vertical Well or Compact Inline Bar) */}
                    {showInputFaders ? (
                      <Box
                        sx={{
                          bgcolor: "#0c1d38",
                          borderRadius: "10px",
                          border: "1px solid rgba(147, 197, 253, 0.12)",
                          px: 0.5,
                          py: 0.65,
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 0.65,
                          flexGrow: 1,
                          minWidth: 0,
                        }}
                      >
                        <Tooltip title="Double-click to reset 0.0 dB" placement="top">
                          <Box
                            onDoubleClick={() =>
                              handlePatchStrip(strip.id, { gainDb: 0 }, true)
                            }
                            sx={{
                              width: "100%",
                              py: 0.25,
                              borderRadius: "5px",
                              bgcolor: DECK_COLORS.oled,
                              border: "1px solid rgba(147, 197, 253, 0.16)",
                              textAlign: "center",
                              cursor: "pointer",
                              userSelect: "none",
                            }}
                          >
                            <Typography
                              className="font-mono"
                              sx={{
                                fontSize: "0.62rem",
                                fontWeight: 700,
                                color: strip.muted
                                  ? DECK_COLORS.red
                                  : DECK_COLORS.yellowLight,
                                lineHeight: 1.25,
                              }}
                            >
                              {formatGainDb(strip.gainDb)}
                            </Typography>
                          </Box>
                        </Tooltip>

                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 0.5,
                            flexGrow: 1,
                            width: "100%",
                            py: 0.15,
                          }}
                        >
                          <MixerMeter
                            leftDb={meter.peakLeftDb}
                            rightDb={meter.peakRightDb}
                            height={252}
                          />
                          <FaderScale height={252} compact />
                          <Slider
                            orientation="vertical"
                            min={-60}
                            max={12}
                            step={0.5}
                            value={strip.gainDb}
                            aria-label={`${strip.name} Gain`}
                            onDoubleClick={() =>
                              handlePatchStrip(strip.id, { gainDb: 0 }, true)
                            }
                            onChange={(_e, val) => {
                              const num = Array.isArray(val) ? val[0] : val;
                              handlePatchStrip(strip.id, { gainDb: num }, false);
                            }}
                            onChangeCommitted={(_e, val) => {
                              const num = Array.isArray(val) ? val[0] : val;
                              handlePatchStrip(strip.id, { gainDb: num }, true);
                            }}
                            sx={getFaderSliderSx(
                              strip.muted ? DECK_COLORS.red : DECK_COLORS.yellow,
                              252
                            )}
                          />
                        </Box>
                      </Box>
                    ) : (
                      <Box
                        sx={{
                          bgcolor: "#0c1d38",
                          borderRadius: "8px",
                          border: "1px solid rgba(147, 197, 253, 0.12)",
                          px: 0.65,
                          py: 0.5,
                          display: "flex",
                          flexDirection: "column",
                          gap: 0.35,
                          minWidth: 0,
                        }}
                      >
                        <Tooltip title="Double-click to reset 0.0 dB" placement="top">
                          <Box
                            onDoubleClick={() =>
                              handlePatchStrip(strip.id, { gainDb: 0 }, true)
                            }
                            sx={{
                              width: "100%",
                              py: 0.2,
                              borderRadius: "4px",
                              bgcolor: DECK_COLORS.oled,
                              border: "1px solid rgba(147, 197, 253, 0.16)",
                              textAlign: "center",
                              cursor: "pointer",
                              userSelect: "none",
                            }}
                          >
                            <Typography
                              className="font-mono"
                              sx={{
                                fontSize: "0.6rem",
                                fontWeight: 700,
                                color: strip.muted
                                  ? DECK_COLORS.red
                                  : DECK_COLORS.yellowLight,
                                lineHeight: 1.2,
                              }}
                            >
                              {formatGainDb(strip.gainDb)}
                            </Typography>
                          </Box>
                        </Tooltip>
                        <Slider
                          min={-60}
                          max={12}
                          step={0.5}
                          value={strip.gainDb}
                          aria-label={`${strip.name} Gain`}
                          onDoubleClick={() =>
                            handlePatchStrip(strip.id, { gainDb: 0 }, true)
                          }
                          onChange={(_e, val) => {
                            const num = Array.isArray(val) ? val[0] : val;
                            handlePatchStrip(strip.id, { gainDb: num }, false);
                          }}
                          onChangeCommitted={(_e, val) => {
                            const num = Array.isArray(val) ? val[0] : val;
                            handlePatchStrip(strip.id, { gainDb: num }, true);
                          }}
                          sx={getCompactHorizontalSliderSx(
                            strip.muted ? DECK_COLORS.red : DECK_COLORS.yellow
                          )}
                        />
                        <MiniSignalBar
                          leftDb={meter.peakLeftDb}
                          rightDb={meter.peakRightDb}
                        />
                      </Box>
                    )}

                    {renderMidiControl(
                      { kind: "mixer.strip.gain", stripId: strip.id, label: strip.name },
                      strip.name,
                      true
                    )}

                    {/* Bottom Mute Button */}
                        <Tooltip
                          title={getTriggerTooltipTitle(
                            `${strip.name} · Mute`,
                            { kind: "mixer.strip.mute", stripId: strip.id }
                          )}
                          placement="top"
                        >
                        <ButtonBase
                          data-testid={`mute-${strip.id}`}
                          onClick={() =>
                            handlePatchStrip(strip.id, { muted: !strip.muted }, true)
                          }
                          sx={{
                            height: 26,
                            width: "100%",
                            mt: "auto",
                            borderRadius: "6px",
                            fontSize: "0.62rem",
                            fontWeight: 800,
                            letterSpacing: "0.05em",
                            color: strip.muted ? "#fff" : "#cbd5e1",
                            bgcolor: strip.muted ? DECK_COLORS.red : "#102544",
                            border: `1px solid ${
                              strip.muted
                                ? DECK_COLORS.red
                                : "rgba(147, 197, 253, 0.16)"
                            }`,
                            ...getMidiTriggerOutlineSx({
                              kind: "mixer.strip.mute",
                              stripId: strip.id,
                            }),
                        transition: "all 120ms ease",
                      }}
                    >
                      {strip.muted ? "MUTED" : "MUTE"}
                    </ButtonBase>
                    </Tooltip>
                  </Paper>
                );
              }

              return (
                <Paper
                  key={strip.id}
                  elevation={0}
                  data-testid={`mixer-strip-${strip.id}`}
                  sx={{
                    minWidth: 164,
                    flex: "1 0 164px",
                    maxWidth: 196,
                    px: 1,
                    py: 1.15,
                    borderRadius: "12px",
                    bgcolor: "#1d3f73",
                    border: `1px solid ${
                      strip.solo
                        ? DECK_COLORS.yellow
                        : strip.muted
                        ? "rgba(244, 63, 94, 0.45)"
                        : DECK_COLORS.border
                    }`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 0.85,
                    backgroundImage: "none",
                  }}
                >
                  {/* Strip Name, Minimize & Remove */}
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.25 }}>
                    <TextField
                      size="small"
                      variant="standard"
                      value={strip.name}
                      onChange={(e) =>
                        handlePatchStrip(strip.id, { name: e.target.value }, true)
                      }
                      inputProps={{ "aria-label": `Strip name ${strip.id}` }}
                      InputProps={{ disableUnderline: true }}
                      sx={{
                        flexGrow: 1,
                        minWidth: 0,
                        "& .MuiInputBase-root": {
                          borderRadius: "5px",
                          px: 0.4,
                          py: 0.15,
                          transition: "background-color 120ms ease",
                          "&:hover": { bgcolor: "rgba(16, 37, 68, 0.55)" },
                          "&.Mui-focused": { bgcolor: "#102544" },
                        },
                        "& input": {
                          color: "#f8fafc",
                          fontWeight: 800,
                          fontSize: "0.8rem",
                          p: 0,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        },
                      }}
                    />
                    <Tooltip title="Minimize strip">
                      <IconButton
                        size="small"
                        data-testid={`toggle-collapse-strip-${strip.id}`}
                        aria-label={`Collapse ${strip.name}`}
                        onClick={() => handleToggleStripCollapsed(strip.id)}
                        sx={{
                          color: "#94a3b8",
                          opacity: 0.6,
                          p: 0.25,
                          flexShrink: 0,
                          "&:hover": {
                            opacity: 1,
                            color: "#f8fafc",
                            bgcolor: "rgba(96, 165, 250, 0.16)",
                          },
                        }}
                      >
                        <UnfoldLessRoundedIcon
                          sx={{ fontSize: 15, transform: "rotate(90deg)" }}
                        />
                      </IconButton>
                    </Tooltip>
                    {mixer.strips.length > 1 && (
                      <Tooltip title="Remove strip">
                        <IconButton
                          size="small"
                          aria-label={`Remove ${strip.name}`}
                          onClick={() => handleRemoveStrip(strip.id)}
                          sx={{
                            color: "#94a3b8",
                            opacity: 0.55,
                            p: 0.25,
                            flexShrink: 0,
                            "&:hover": {
                              opacity: 1,
                              color: DECK_COLORS.red,
                              bgcolor: "rgba(244, 63, 94, 0.12)",
                            },
                          }}
                        >
                          <DeleteOutlineRoundedIcon sx={{ fontSize: 15 }} />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Box>

                  {/* Source Kind Toggle */}
                  <ToggleButtonGroup
                    exclusive
                    fullWidth
                    size="small"
                    value={strip.sourceKind}
                    onChange={(_e, next: MixerSourceKind | null) => {
                      if (!next) return;
                      handlePatchStrip(strip.id, { sourceKind: next }, true);
                    }}
                    sx={{
                      bgcolor: "#102544",
                      borderRadius: "7px",
                      p: "2px",
                      "& .MuiToggleButton-root": {
                        py: 0.25,
                        px: 0.4,
                        fontSize: "0.64rem",
                        fontWeight: 700,
                        textTransform: "none",
                        color: "#94a3b8",
                        border: "none",
                        borderRadius: "5px !important",
                        gap: 0.3,
                        lineHeight: 1.4,
                        "&.Mui-selected": {
                          bgcolor: "#2979ff",
                          color: "#f8fafc",
                          "&:hover": { bgcolor: "#1d4ed8" },
                        },
                      },
                    }}
                  >
                    <ToggleButton
                      value="MIXER_SOURCE_DEVICE"
                      data-testid={`strip-source-device-${strip.id}`}
                      aria-label="Device"
                    >
                      <MicRoundedIcon sx={{ fontSize: 12 }} />
                      Dev
                    </ToggleButton>
                    <ToggleButton
                      value="MIXER_SOURCE_APP"
                      data-testid={`strip-source-app-${strip.id}`}
                      aria-label="App"
                    >
                      <AppsRoundedIcon sx={{ fontSize: 12 }} />
                      App
                    </ToggleButton>
                    <ToggleButton
                      value="MIXER_SOURCE_SOUNDBOARD"
                      data-testid={`strip-source-soundboard-${strip.id}`}
                      aria-label="Sounds"
                    >
                      <LibraryMusicRoundedIcon sx={{ fontSize: 12 }} />
                      Sfx
                    </ToggleButton>
                  </ToggleButtonGroup>

                  {/* Source Picker (uniform 30px height across all modes) */}
                  {strip.sourceKind === "MIXER_SOURCE_SOUNDBOARD" ? (
                    <Tooltip title="Clips played in Sounds route here live">
                      <Box
                        sx={{
                          height: 30,
                          px: 1,
                          borderRadius: "7px",
                          bgcolor: "#102544",
                          border: "1px solid rgba(255, 212, 59, 0.3)",
                          display: "flex",
                          alignItems: "center",
                          gap: 0.6,
                        }}
                      >
                        <LibraryMusicRoundedIcon
                          sx={{ fontSize: 13, color: DECK_COLORS.yellowLight, flexShrink: 0 }}
                        />
                        <Typography
                          variant="caption"
                          noWrap
                          sx={{
                            color: DECK_COLORS.yellowLight,
                            fontWeight: 700,
                            fontSize: "0.7rem",
                          }}
                        >
                          Soundboard Bus
                        </Typography>
                      </Box>
                    </Tooltip>
                  ) : strip.sourceKind === "MIXER_SOURCE_APP" ? (
                    <Tooltip
                      title={
                        selectedApp
                          ? `${selectedApp.displayName} (${selectedApp.processName})`
                          : "Select a running application"
                      }
                      placement="top"
                    >
                      <FormControl fullWidth size="small">
                        <Select
                          displayEmpty
                          value={strip.appPid > 0 ? String(strip.appPid) : ""}
                          data-testid={`strip-app-select-${strip.id}`}
                          inputProps={{ "aria-label": "Running App" }}
                          renderValue={(value) => {
                            if (!value) {
                              return (
                                <Typography
                                  component="span"
                                  sx={{ color: "#7c98be", fontSize: "0.7rem" }}
                                >
                                  Running App...
                                </Typography>
                              );
                            }
                            const app = mixer.runningApps.find(
                              (a) => String(a.pid) === String(value)
                            );
                            return app
                              ? app.displayName
                              : strip.appName || String(value);
                          }}
                          onChange={(e) => {
                            const pid = Number(e.target.value);
                            const app = mixer.runningApps.find(
                              (a) => a.pid === pid
                            );
                            handlePatchStrip(
                              strip.id,
                              {
                                appPid: pid,
                                appName: app?.displayName ?? "",
                              },
                              true
                            );
                          }}
                          sx={COMPACT_SELECT_SX}
                        >
                          <MenuItem value="">
                            <em>None</em>
                          </MenuItem>
                          {mixer.runningApps.map((app) => (
                            <MenuItem key={app.pid} value={String(app.pid)}>
                              {app.displayName} ({app.processName})
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    </Tooltip>
                  ) : (
                    <Tooltip
                      title={strip.deviceName || "Select an input device"}
                      placement="top"
                    >
                      <FormControl fullWidth size="small">
                        <Select
                          displayEmpty
                          value={strip.deviceName}
                          inputProps={{ "aria-label": "Input Device" }}
                          renderValue={(value) =>
                            value ? (
                              value
                            ) : (
                              <Typography
                                component="span"
                                sx={{ color: "#7c98be", fontSize: "0.7rem" }}
                              >
                                Input Device...
                              </Typography>
                            )
                          }
                          onChange={(e) => {
                            const name = e.target.value;
                            const match = fallbackInputDevices.find(
                              (d) => d.name === name
                            );
                            handlePatchStrip(
                              strip.id,
                              {
                                deviceName: name,
                                deviceType: match?.type ?? strip.deviceType,
                              },
                              true
                            );
                          }}
                          sx={COMPACT_SELECT_SX}
                        >
                          <MenuItem value="">
                            <em>None</em>
                          </MenuItem>
                          {fallbackInputDevices.map((d) => (
                            <MenuItem key={`${d.type}:${d.name}`} value={d.name}>
                              {d.name}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    </Tooltip>
                  )}

                  {/* FX Chain Picker + fixed 22px status row */}
                  <Box sx={{ display: "flex", flexDirection: "column", gap: 0.45 }}>
                    <Tooltip
                      title={strip.graphId ? selectedFxLabel : "Assign DSP FX chain"}
                      placement="top"
                    >
                      <FormControl fullWidth size="small">
                        <Select
                          displayEmpty
                          value={strip.graphId}
                          data-testid={`strip-fx-select-${strip.id}`}
                          inputProps={{ "aria-label": "FX Chain" }}
                          renderValue={(value) => {
                            if (!value) {
                              return (
                                <Typography
                                  component="span"
                                  sx={{ color: "#7c98be", fontSize: "0.7rem" }}
                                >
                                  FX Chain...
                                </Typography>
                              );
                            }
                            return (
                              fxOptions.find((opt) => opt.id === value)?.label ??
                              value
                            );
                          }}
                          onChange={(e) =>
                            handleSelectFxChain(strip, e.target.value)
                          }
                          sx={COMPACT_SELECT_SX}
                        >
                          <MenuItem value="">
                            <em>Direct (No FX)</em>
                          </MenuItem>
                          {fxOptions.map((opt) => (
                            <MenuItem key={opt.id} value={opt.id}>
                              {opt.label}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    </Tooltip>

                    <Box
                      sx={{
                        height: 22,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 0.5,
                      }}
                    >
                      {strip.graphId ? (
                        <>
                          <Chip
                            clickable
                            size="small"
                            label={strip.fxBypass ? "FX Bypassed" : "FX Active"}
                            onClick={() =>
                              handlePatchStrip(
                                strip.id,
                                { fxBypass: !strip.fxBypass },
                                true
                              )
                            }
                            sx={{
                              height: 20,
                              flexGrow: 1,
                              fontSize: "0.6rem",
                              fontWeight: 700,
                              bgcolor: strip.fxBypass
                                ? "rgba(245, 158, 11, 0.2)"
                                : "rgba(34, 197, 94, 0.16)",
                              color: strip.fxBypass
                                ? "#fcd34d"
                                : DECK_COLORS.ledGreen,
                              border: `1px solid ${
                                strip.fxBypass
                                  ? "rgba(245, 158, 11, 0.45)"
                                  : "rgba(34, 197, 94, 0.35)"
                              }`,
                              ...getMidiTriggerOutlineSx({
                                kind: "mixer.strip.fxBypass",
                                stripId: strip.id,
                              }),
                            }}
                          />
                          <Tooltip title="Edit chain in Patchbay">
                            <IconButton
                              size="small"
                              aria-label="Edit FX chain"
                              onClick={() => handleEditStripGraph(strip.graphId)}
                              sx={{
                                color: "#bfdbfe",
                                bgcolor: "#102544",
                                width: 22,
                                height: 22,
                                p: 0,
                                borderRadius: "6px",
                                border: "1px solid rgba(147, 197, 253, 0.2)",
                                flexShrink: 0,
                                "&:hover": { bgcolor: "#1a3560" },
                              }}
                            >
                              <OpenInNewRoundedIcon sx={{ fontSize: 13 }} />
                            </IconButton>
                          </Tooltip>
                        </>
                      ) : (
                        <Typography
                          variant="caption"
                          sx={{
                            fontSize: "0.6rem",
                            color: "#6b86ab",
                            px: 0.4,
                            lineHeight: "20px",
                          }}
                        >
                          Direct · No DSP
                        </Typography>
                      )}
                    </Box>
                  </Box>

                  {renderMidiControl(
                    { kind: "mixer.strip.gain", stripId: strip.id, label: strip.name },
                    strip.name,
                    false
                  )}

                  {/* Lower Console Work Area: Vertical Well+Rail OR Compact Stacked Controls */}
                  {showInputFaders ? (
                    <Box
                      sx={{
                        display: "grid",
                        gridTemplateColumns: "minmax(0, 1fr) 48px",
                        gap: 0.85,
                        pt: 0.85,
                        borderTop: "1px solid rgba(147, 197, 253, 0.14)",
                        flexGrow: 1,
                        alignItems: "stretch",
                      }}
                    >
                      {/* Left Column: Recessed Fader & Meter Well */}
                      <Box
                        sx={{
                          bgcolor: "#0c1d38",
                          borderRadius: "10px",
                          border: "1px solid rgba(147, 197, 253, 0.12)",
                          px: 0.75,
                          py: 0.75,
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 0.75,
                          minWidth: 0,
                        }}
                      >
                        <Tooltip title="Double-click to reset 0.0 dB" placement="top">
                          <Box
                            onDoubleClick={() =>
                              handlePatchStrip(strip.id, { gainDb: 0 }, true)
                            }
                            sx={{
                              width: "100%",
                              py: 0.25,
                              borderRadius: "5px",
                              bgcolor: DECK_COLORS.oled,
                              border: "1px solid rgba(147, 197, 253, 0.16)",
                              textAlign: "center",
                              cursor: "pointer",
                              userSelect: "none",
                            }}
                          >
                            <Typography
                              className="font-mono"
                              sx={{
                                fontSize: "0.66rem",
                                fontWeight: 700,
                                color: strip.muted
                                  ? DECK_COLORS.red
                                  : DECK_COLORS.yellowLight,
                                lineHeight: 1.25,
                              }}
                            >
                              {formatGainDb(strip.gainDb)}
                            </Typography>
                          </Box>
                        </Tooltip>

                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 0.75,
                            flexGrow: 1,
                            width: "100%",
                            py: 0.25,
                          }}
                        >
                          <MixerMeter
                            leftDb={meter.peakLeftDb}
                            rightDb={meter.peakRightDb}
                            height={252}
                          />
                          <FaderScale height={252} />
                          <Slider
                            orientation="vertical"
                            min={-60}
                            max={12}
                            step={0.5}
                            value={strip.gainDb}
                            aria-label={`${strip.name} Gain`}
                            onDoubleClick={() =>
                              handlePatchStrip(strip.id, { gainDb: 0 }, true)
                            }
                            onChange={(_e, val) => {
                              const num = Array.isArray(val) ? val[0] : val;
                              handlePatchStrip(strip.id, { gainDb: num }, false);
                            }}
                            onChangeCommitted={(_e, val) => {
                              const num = Array.isArray(val) ? val[0] : val;
                              handlePatchStrip(strip.id, { gainDb: num }, true);
                            }}
                            sx={getFaderSliderSx(
                              strip.muted ? DECK_COLORS.red : DECK_COLORS.yellow,
                              252
                            )}
                          />
                        </Box>
                      </Box>

                      {/* Right Column: 48px Tactile Bus & Switch Rail */}
                      <Box
                        sx={{
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                          gap: 0.75,
                          width: 48,
                        }}
                      >
                        {/* Bus Send Keys (A1/A2, B1/B2) */}
                        <Box
                          sx={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 0.5,
                          }}
                        >
                          <Typography
                            variant="caption"
                            sx={{
                              fontSize: "0.52rem",
                              fontWeight: 800,
                              letterSpacing: "0.1em",
                              color: "#6b86ab",
                              textAlign: "center",
                              lineHeight: 1,
                              mb: 0.15,
                            }}
                          >
                            SEND
                          </Typography>
                          {mixer.buses.map((bus, idx) => {
                            const active = strip.routes.includes(bus.id);
                            const isMonitor = bus.id.startsWith("A");
                            const litColor = isMonitor
                              ? DECK_COLORS.yellow
                              : DECK_COLORS.ledGreen;
                            const isFirstVirtual = idx === 2;
                            return (
                              <Tooltip
                                key={bus.id}
                                title={getTriggerTooltipTitle(
                              `Route to ${bus.id} (${BUS_HINTS[bus.id] ?? bus.name})`,
                              {
                                kind: "mixer.strip.route",
                                stripId: strip.id,
                                busId: bus.id,
                              }
                            )}
                                placement="right"
                              >
                                <ButtonBase
                                  data-testid={`route-${strip.id}-${bus.id}`}
                                  onClick={() => handleToggleRoute(strip.id, bus.id)}
                                  sx={{
                                    width: 48,
                                    height: 25,
                                    mt: isFirstVirtual ? 0.35 : 0,
                                    borderRadius: "6px",
                                    fontSize: "0.66rem",
                                    fontWeight: 800,
                                    letterSpacing: "0.06em",
                                    color: active ? "#071122" : "#94a3b8",
                                    bgcolor: active ? litColor : "#102544",
                                    border: `1px solid ${
                                      active
                                        ? litColor
                                        : "rgba(147, 197, 253, 0.18)"
                                    }`,
                                    boxShadow: active
                                      ? `0 0 8px ${alpha(litColor, 0.42)}`
                                      : "none",
                                    transition: "all 120ms ease",
                                    "&:hover": {
                                      borderColor: active
                                        ? litColor
                                        : "rgba(147, 197, 253, 0.4)",
                                    },
                                    ...getMidiTriggerOutlineSx({
                                      kind: "mixer.strip.route",
                                      stripId: strip.id,
                                      busId: bus.id,
                                    }),
                                  }}
                                >
                                  {bus.id}
                                </ButtonBase>
                              </Tooltip>
                            );
                          })}
                        </Box>

                        {/* Strip State Keys (MONO / SOLO / MUTE) */}
                        <Box
                          sx={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 0.5,
                            pt: 0.75,
                            borderTop: "1px solid rgba(147, 197, 253, 0.12)",
                          }}
                        >
                          <Tooltip
                            title={getTriggerTooltipTitle(
                              `${strip.name} · Mono`,
                              { kind: "mixer.strip.mono", stripId: strip.id }
                            )}
                            placement="left"
                          >
                          <ButtonBase
                            data-testid={`mono-${strip.id}`}
                            onClick={() =>
                              handlePatchStrip(
                                strip.id,
                                { mono: !strip.mono },
                                true
                              )
                            }
                            sx={{
                              width: 48,
                              height: 23,
                              borderRadius: "6px",
                              fontSize: "0.58rem",
                              fontWeight: 800,
                              letterSpacing: "0.04em",
                              color: strip.mono ? "#071122" : "#cbd5e1",
                              bgcolor: strip.mono ? "#60a5fa" : "#102544",
                              border: `1px solid ${
                                strip.mono
                                  ? "#60a5fa"
                                  : "rgba(147, 197, 253, 0.16)"
                              }`,
                              transition: "all 120ms ease",
                              ...getMidiTriggerOutlineSx({
                                kind: "mixer.strip.mono",
                                stripId: strip.id,
                              }),
                            }}
                          >
                            MONO
                          </ButtonBase>
                          </Tooltip>
                          <Tooltip
                            title={getTriggerTooltipTitle(
                              `${strip.name} · Solo`,
                              { kind: "mixer.strip.solo", stripId: strip.id }
                            )}
                            placement="left"
                          >
                          <ButtonBase
                            data-testid={`solo-${strip.id}`}
                            onClick={() =>
                              handlePatchStrip(
                                strip.id,
                                { solo: !strip.solo },
                                true
                              )
                            }
                            sx={{
                              width: 48,
                              height: 23,
                              borderRadius: "6px",
                              fontSize: "0.58rem",
                              fontWeight: 800,
                              letterSpacing: "0.04em",
                              color: strip.solo ? "#071122" : "#cbd5e1",
                              bgcolor: strip.solo ? DECK_COLORS.yellow : "#102544",
                              border: `1px solid ${
                                strip.solo
                                  ? DECK_COLORS.yellow
                                  : "rgba(147, 197, 253, 0.16)"
                              }`,
                              transition: "all 120ms ease",
                              ...getMidiTriggerOutlineSx({
                                kind: "mixer.strip.solo",
                                stripId: strip.id,
                              }),
                            }}
                          >
                            SOLO
                          </ButtonBase>
                          </Tooltip>
                          <Tooltip
                            title={getTriggerTooltipTitle(
                              `${strip.name} · Mute`,
                              { kind: "mixer.strip.mute", stripId: strip.id }
                            )}
                            placement="left"
                          >
                          <ButtonBase
                            data-testid={`mute-${strip.id}`}
                            onClick={() =>
                              handlePatchStrip(
                                strip.id,
                                { muted: !strip.muted },
                                true
                              )
                            }
                            sx={{
                              width: 48,
                              height: 23,
                              borderRadius: "6px",
                              fontSize: "0.58rem",
                              fontWeight: 800,
                              letterSpacing: "0.04em",
                              color: strip.muted ? "#fff" : "#cbd5e1",
                              bgcolor: strip.muted ? DECK_COLORS.red : "#102544",
                              border: `1px solid ${
                                strip.muted
                                  ? DECK_COLORS.red
                                  : "rgba(147, 197, 253, 0.16)"
                              }`,
                              transition: "all 120ms ease",
                              ...getMidiTriggerOutlineSx({
                                kind: "mixer.strip.mute",
                                stripId: strip.id,
                              }),
                            }}
                          >
                            MUTE
                          </ButtonBase>
                          </Tooltip>
                        </Box>
                      </Box>
                    </Box>
                  ) : (
                    <Box
                      sx={{
                        pt: 0.7,
                        borderTop: "1px solid rgba(147, 197, 253, 0.14)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 0.65,
                        flexGrow: 1,
                      }}
                    >
                      {/* Single-row Bus Sends (A1 A2 B1 B2) */}
                      <Box
                        sx={{
                          display: "grid",
                          gridTemplateColumns: "repeat(4, 1fr)",
                          gap: 0.4,
                        }}
                      >
                        {mixer.buses.map((bus) => {
                          const active = strip.routes.includes(bus.id);
                          const isMonitor = bus.id.startsWith("A");
                          const litColor = isMonitor
                            ? DECK_COLORS.yellow
                            : DECK_COLORS.ledGreen;
                          return (
                            <Tooltip
                              key={bus.id}
                              title={getTriggerTooltipTitle(
                              `Route to ${bus.id} (${BUS_HINTS[bus.id] ?? bus.name})`,
                              {
                                kind: "mixer.strip.route",
                                stripId: strip.id,
                                busId: bus.id,
                              }
                            )}
                              placement="top"
                            >
                              <ButtonBase
                                data-testid={`route-${strip.id}-${bus.id}`}
                                onClick={() => handleToggleRoute(strip.id, bus.id)}
                                sx={{
                                  height: 22,
                                  borderRadius: "5px",
                                  fontSize: "0.58rem",
                                  fontWeight: 800,
                                  letterSpacing: "0.04em",
                                  color: active ? "#071122" : "#94a3b8",
                                  bgcolor: active ? litColor : "#102544",
                                  border: `1px solid ${
                                    active
                                      ? litColor
                                      : "rgba(147, 197, 253, 0.18)"
                                  }`,
                                  boxShadow: active
                                    ? `0 0 6px ${alpha(litColor, 0.4)}`
                                    : "none",
                                  transition: "all 120ms ease",
                                  ...getMidiTriggerOutlineSx({
                                    kind: "mixer.strip.route",
                                    stripId: strip.id,
                                    busId: bus.id,
                                  }),
                                }}
                              >
                                {bus.id}
                              </ButtonBase>
                            </Tooltip>
                          );
                        })}
                      </Box>

                      {/* Compact Inline Gain Bar */}
                      <Box
                        sx={{
                          bgcolor: "#0c1d38",
                          borderRadius: "8px",
                          border: "1px solid rgba(147, 197, 253, 0.12)",
                          px: 0.75,
                          py: 0.5,
                          display: "flex",
                          flexDirection: "column",
                          gap: 0.35,
                        }}
                      >
                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 0.75,
                          }}
                        >
                          <Slider
                            min={-60}
                            max={12}
                            step={0.5}
                            value={strip.gainDb}
                            aria-label={`${strip.name} Gain`}
                            onDoubleClick={() =>
                              handlePatchStrip(strip.id, { gainDb: 0 }, true)
                            }
                            onChange={(_e, val) => {
                              const num = Array.isArray(val) ? val[0] : val;
                              handlePatchStrip(strip.id, { gainDb: num }, false);
                            }}
                            onChangeCommitted={(_e, val) => {
                              const num = Array.isArray(val) ? val[0] : val;
                              handlePatchStrip(strip.id, { gainDb: num }, true);
                            }}
                            sx={{
                              flexGrow: 1,
                              ...getCompactHorizontalSliderSx(
                                strip.muted ? DECK_COLORS.red : DECK_COLORS.yellow
                              ),
                            }}
                          />
                          <Tooltip title="Double-click to reset 0.0 dB" placement="top">
                            <Box
                              onDoubleClick={() =>
                                handlePatchStrip(strip.id, { gainDb: 0 }, true)
                              }
                              sx={{
                                width: 50,
                                flexShrink: 0,
                                py: 0.2,
                                borderRadius: "4px",
                                bgcolor: DECK_COLORS.oled,
                                border: "1px solid rgba(147, 197, 253, 0.16)",
                                textAlign: "center",
                                cursor: "pointer",
                                userSelect: "none",
                              }}
                            >
                              <Typography
                                className="font-mono"
                                sx={{
                                  fontSize: "0.58rem",
                                  fontWeight: 700,
                                  color: strip.muted
                                    ? DECK_COLORS.red
                                    : DECK_COLORS.yellowLight,
                                  lineHeight: 1.2,
                                }}
                              >
                                {formatGainDb(strip.gainDb)}
                              </Typography>
                            </Box>
                          </Tooltip>
                        </Box>
                        <MiniSignalBar
                          leftDb={meter.peakLeftDb}
                          rightDb={meter.peakRightDb}
                        />
                      </Box>

                      {/* Single-row Channel Switches (MONO / SOLO / MUTE) */}
                      <Box
                        sx={{
                          display: "grid",
                          gridTemplateColumns: "repeat(3, 1fr)",
                          gap: 0.4,
                          mt: "auto",
                        }}
                      >
                        <Tooltip
                          title={getTriggerTooltipTitle(
                            `${strip.name} · Mono`,
                            { kind: "mixer.strip.mono", stripId: strip.id }
                          )}
                          placement="top"
                        >
                        <ButtonBase
                          data-testid={`mono-${strip.id}`}
                          onClick={() =>
                            handlePatchStrip(
                              strip.id,
                              { mono: !strip.mono },
                              true
                            )
                          }
                          sx={{
                            height: 23,
                            borderRadius: "6px",
                            fontSize: "0.58rem",
                            fontWeight: 800,
                            letterSpacing: "0.04em",
                            color: strip.mono ? "#071122" : "#cbd5e1",
                            bgcolor: strip.mono ? "#60a5fa" : "#102544",
                            border: `1px solid ${
                              strip.mono
                                ? "#60a5fa"
                                : "rgba(147, 197, 253, 0.16)"
                            }`,
                            transition: "all 120ms ease",
                            ...getMidiTriggerOutlineSx({
                              kind: "mixer.strip.mono",
                              stripId: strip.id,
                            }),
                          }}
                        >
                          MONO
                        </ButtonBase>
                        </Tooltip>
                        <Tooltip
                          title={getTriggerTooltipTitle(
                            `${strip.name} · Solo`,
                            { kind: "mixer.strip.solo", stripId: strip.id }
                          )}
                          placement="top"
                        >
                        <ButtonBase
                          data-testid={`solo-${strip.id}`}
                          onClick={() =>
                            handlePatchStrip(
                              strip.id,
                              { solo: !strip.solo },
                              true
                            )
                          }
                          sx={{
                            height: 23,
                            borderRadius: "6px",
                            fontSize: "0.58rem",
                            fontWeight: 800,
                            letterSpacing: "0.04em",
                            color: strip.solo ? "#071122" : "#cbd5e1",
                            bgcolor: strip.solo ? DECK_COLORS.yellow : "#102544",
                            border: `1px solid ${
                              strip.solo
                                ? DECK_COLORS.yellow
                                : "rgba(147, 197, 253, 0.16)"
                            }`,
                            transition: "all 120ms ease",
                            ...getMidiTriggerOutlineSx({
                              kind: "mixer.strip.solo",
                              stripId: strip.id,
                            }),
                          }}
                        >
                          SOLO
                        </ButtonBase>
                        </Tooltip>
                        <Tooltip
                          title={getTriggerTooltipTitle(
                            `${strip.name} · Mute`,
                            { kind: "mixer.strip.mute", stripId: strip.id }
                          )}
                          placement="top"
                        >
                        <ButtonBase
                          data-testid={`mute-${strip.id}`}
                          onClick={() =>
                            handlePatchStrip(
                              strip.id,
                              { muted: !strip.muted },
                              true
                            )
                          }
                          sx={{
                            height: 23,
                            borderRadius: "6px",
                            fontSize: "0.58rem",
                            fontWeight: 800,
                            letterSpacing: "0.04em",
                            color: strip.muted ? "#fff" : "#cbd5e1",
                            bgcolor: strip.muted ? DECK_COLORS.red : "#102544",
                            border: `1px solid ${
                              strip.muted
                                ? DECK_COLORS.red
                                : "rgba(147, 197, 253, 0.16)"
                            }`,
                            transition: "all 120ms ease",
                            ...getMidiTriggerOutlineSx({
                              kind: "mixer.strip.mute",
                              stripId: strip.id,
                            }),
                          }}
                        >
                          MUTE
                        </ButtonBase>
                        </Tooltip>
                      </Box>
                    </Box>
                  )}
                </Paper>
              );
            })}
          </Box>
        </Box>

        {/* Master Outputs Bay (A1, A2, B1, B2) */}
        <Box
          sx={{
            bgcolor: "rgba(9, 22, 43, 0.62)",
            borderRadius: "14px",
            border: "1px solid rgba(147, 197, 253, 0.18)",
            p: 1,
            display: "flex",
            flexDirection: "column",
            gap: 0.75,
            flexShrink: 0,
            minWidth: 0,
          }}
        >
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1,
              px: 0.5,
              minHeight: 18,
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
              <Typography
                variant="caption"
                sx={{
                  fontSize: "0.62rem",
                  fontWeight: 800,
                  letterSpacing: "0.1em",
                  color: "#cbd5e1",
                }}
              >
                MASTER OUTPUTS
              </Typography>
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.65 }}>
                <Tooltip title="A buses: local monitor outputs">
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.35 }}>
                    <Box
                      sx={{
                        width: 6,
                        height: 6,
                        borderRadius: "50%",
                        bgcolor: DECK_COLORS.yellow,
                      }}
                    />
                    <Typography
                      variant="caption"
                      sx={{ fontSize: "0.58rem", fontWeight: 700, color: "#94a3b8" }}
                    >
                      A
                    </Typography>
                  </Box>
                </Tooltip>
                <Tooltip title="B buses: virtual outputs">
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.35 }}>
                    <Box
                      sx={{
                        width: 6,
                        height: 6,
                        borderRadius: "50%",
                        bgcolor: DECK_COLORS.ledGreen,
                      }}
                    />
                    <Typography
                      variant="caption"
                      sx={{ fontSize: "0.58rem", fontWeight: 700, color: "#94a3b8" }}
                    >
                      B
                    </Typography>
                  </Box>
                </Tooltip>
              </Box>
            </Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.65 }}>
              <Tooltip
                title={
                  showOutputFaders
                    ? "Hide output faders & meters"
                    : "Show output faders & meters"
                }
              >
                <ButtonBase
                  data-testid="toggle-output-faders"
                  aria-pressed={showOutputFaders}
                  onClick={() => dispatch(setShowOutputFaders(!showOutputFaders))}
                  sx={getBayTogglePillSx(showOutputFaders)}
                >
                  <EqualizerRoundedIcon sx={{ fontSize: 12 }} />
                  Faders
                </ButtonBase>
              </Tooltip>
              <Tooltip
                title={
                  allBusesCollapsed
                    ? "Expand all output buses"
                    : "Minimize all output buses"
                }
              >
                <ButtonBase
                  data-testid="toggle-collapse-all-buses"
                  aria-pressed={allBusesCollapsed}
                  aria-label={
                    allBusesCollapsed
                      ? "Expand all output buses"
                      : "Minimize all output buses"
                  }
                  onClick={handleToggleAllBusesCollapsed}
                  sx={getBayTogglePillSx(allBusesCollapsed)}
                >
                  {allBusesCollapsed ? (
                    <UnfoldMoreRoundedIcon
                      sx={{ fontSize: 12, transform: "rotate(90deg)" }}
                    />
                  ) : (
                    <UnfoldLessRoundedIcon
                      sx={{ fontSize: 12, transform: "rotate(90deg)" }}
                    />
                  )}
                  Slim
                </ButtonBase>
              </Tooltip>
            </Box>
          </Box>

          <Box
            sx={{
              display: "flex",
              gap: 1,
              overflowX: "auto",
              alignItems: "stretch",
              flexGrow: 1,
              pb: 0.25,
            }}
          >
            {mixer.buses.map((bus) => {
              const meter = meters.buses[bus.id] ?? {
                id: bus.id,
                peakLeftDb: -100,
                peakRightDb: -100,
                active: false,
              };
              const isMonitor = bus.id.startsWith("A");
              const accent = isMonitor ? DECK_COLORS.yellow : DECK_COLORS.ledGreen;
              const isCollapsed = Boolean(collapsedBuses[bus.id]);

              if (isCollapsed) {
                return (
                  <Paper
                    key={bus.id}
                    elevation={0}
                    data-testid={`mixer-bus-${bus.id}`}
                    sx={{
                      width: 90,
                      flexShrink: 0,
                      px: 0.75,
                      py: 1.15,
                      borderRadius: "12px",
                      bgcolor: "#122a4d",
                      border: `1px solid ${
                        bus.muted ? "rgba(244, 63, 94, 0.45)" : alpha(accent, 0.35)
                      }`,
                      display: "flex",
                      flexDirection: "column",
                      gap: 0.7,
                      backgroundImage: "none",
                    }}
                  >
                    {/* Row 1: Bus Chip + Expand */}
                    <Box
                      sx={{
                        height: 22,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <Chip
                        size="small"
                        label={bus.id}
                        sx={{
                          height: 18,
                          fontSize: "0.6rem",
                          fontWeight: 900,
                          bgcolor: accent,
                          color: "#071122",
                          flexShrink: 0,
                          "& .MuiChip-label": { px: 0.55 },
                        }}
                      />
                      <Tooltip title="Expand bus controls">
                        <IconButton
                          size="small"
                          data-testid={`toggle-collapse-bus-${bus.id}`}
                          aria-label={`Expand ${bus.name}`}
                          onClick={() => handleToggleBusCollapsed(bus.id)}
                          sx={{
                            width: 18,
                            height: 18,
                            p: 0,
                            borderRadius: "4px",
                            color: "#94a3b8",
                            opacity: 0.8,
                            "&:hover": {
                              opacity: 1,
                              color: "#f8fafc",
                              bgcolor: "rgba(148, 163, 184, 0.16)",
                            },
                          }}
                        >
                          <UnfoldMoreRoundedIcon
                            sx={{ fontSize: 15, transform: "rotate(90deg)" }}
                          />
                        </IconButton>
                      </Tooltip>
                    </Box>

                    {/* Row 2: Bus Name */}
                    <Tooltip
                      title={`${bus.name} — ${BUS_HINTS[bus.id] ?? "Output Bus"}`}
                      placement="top"
                    >
                      <Typography
                        noWrap
                        sx={{
                          height: 16,
                          fontSize: "0.68rem",
                          fontWeight: 800,
                          color: "#f8fafc",
                          lineHeight: "16px",
                        }}
                      >
                        {bus.name}
                      </Typography>
                    </Tooltip>

                    {/* Row 3: Output Device Summary Pill */}
                    <Tooltip
                      title={
                        bus.deviceName
                          ? `Output: ${bus.deviceName}`
                          : `No output device (${BUS_HINTS[bus.id] ?? "Output Bus"})`
                      }
                      placement="top"
                    >
                      <Box
                        sx={{
                          height: 22,
                          px: 0.55,
                          borderRadius: "6px",
                          bgcolor: "#0d203c",
                          border: "1px solid rgba(147, 197, 253, 0.14)",
                          display: "flex",
                          alignItems: "center",
                          minWidth: 0,
                        }}
                      >
                        <Typography
                          variant="caption"
                          noWrap
                          sx={{
                            fontSize: "0.58rem",
                            color: bus.deviceName ? "#cbd5e1" : "#8ca6c9",
                            lineHeight: 1,
                          }}
                        >
                          {bus.deviceName || BUS_SHORT_HINTS[bus.id] || "No Output"}
                        </Typography>
                      </Box>
                    </Tooltip>

                    {/* Gain & Meter Module (Vertical Well or Compact Inline Bar) */}
                    {showOutputFaders ? (
                      <Box
                        sx={{
                          bgcolor: "#0a1932",
                          borderRadius: "10px",
                          border: "1px solid rgba(147, 197, 253, 0.12)",
                          px: 0.5,
                          py: 0.65,
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 0.65,
                          flexGrow: 1,
                          minWidth: 0,
                        }}
                      >
                        <Tooltip title="Double-click to reset 0.0 dB" placement="top">
                          <Box
                            onDoubleClick={() =>
                              handlePatchBus(bus.id, { gainDb: 0 }, true)
                            }
                            sx={{
                              width: "100%",
                              py: 0.25,
                              borderRadius: "5px",
                              bgcolor: DECK_COLORS.oled,
                              border: "1px solid rgba(147, 197, 253, 0.16)",
                              textAlign: "center",
                              cursor: "pointer",
                              userSelect: "none",
                            }}
                          >
                            <Typography
                              className="font-mono"
                              sx={{
                                fontSize: "0.62rem",
                                fontWeight: 700,
                                color: bus.muted ? DECK_COLORS.red : accent,
                                lineHeight: 1.25,
                              }}
                            >
                              {formatGainDb(bus.gainDb)}
                            </Typography>
                          </Box>
                        </Tooltip>

                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 0.5,
                            flexGrow: 1,
                            width: "100%",
                            py: 0.15,
                          }}
                        >
                          <MixerMeter
                            leftDb={meter.peakLeftDb}
                            rightDb={meter.peakRightDb}
                            height={286}
                          />
                          <FaderScale height={286} compact />
                          <Slider
                            orientation="vertical"
                            min={-60}
                            max={12}
                            step={0.5}
                            value={bus.gainDb}
                            aria-label={`${bus.id} Gain`}
                            onDoubleClick={() =>
                              handlePatchBus(bus.id, { gainDb: 0 }, true)
                            }
                            onChange={(_e, val) => {
                              const num = Array.isArray(val) ? val[0] : val;
                              handlePatchBus(bus.id, { gainDb: num }, false);
                            }}
                            onChangeCommitted={(_e, val) => {
                              const num = Array.isArray(val) ? val[0] : val;
                              handlePatchBus(bus.id, { gainDb: num }, true);
                            }}
                            sx={getFaderSliderSx(
                              bus.muted ? DECK_COLORS.red : accent,
                              286
                            )}
                          />
                        </Box>
                      </Box>
                    ) : (
                      <Box
                        sx={{
                          bgcolor: "#0a1932",
                          borderRadius: "8px",
                          border: "1px solid rgba(147, 197, 253, 0.12)",
                          px: 0.65,
                          py: 0.5,
                          display: "flex",
                          flexDirection: "column",
                          gap: 0.35,
                          minWidth: 0,
                        }}
                      >
                        <Tooltip title="Double-click to reset 0.0 dB" placement="top">
                          <Box
                            onDoubleClick={() =>
                              handlePatchBus(bus.id, { gainDb: 0 }, true)
                            }
                            sx={{
                              width: "100%",
                              py: 0.2,
                              borderRadius: "4px",
                              bgcolor: DECK_COLORS.oled,
                              border: "1px solid rgba(147, 197, 253, 0.16)",
                              textAlign: "center",
                              cursor: "pointer",
                              userSelect: "none",
                            }}
                          >
                            <Typography
                              className="font-mono"
                              sx={{
                                fontSize: "0.6rem",
                                fontWeight: 700,
                                color: bus.muted ? DECK_COLORS.red : accent,
                                lineHeight: 1.2,
                              }}
                            >
                              {formatGainDb(bus.gainDb)}
                            </Typography>
                          </Box>
                        </Tooltip>
                        <Slider
                          min={-60}
                          max={12}
                          step={0.5}
                          value={bus.gainDb}
                          aria-label={`${bus.id} Gain`}
                          onDoubleClick={() =>
                            handlePatchBus(bus.id, { gainDb: 0 }, true)
                          }
                          onChange={(_e, val) => {
                            const num = Array.isArray(val) ? val[0] : val;
                            handlePatchBus(bus.id, { gainDb: num }, false);
                          }}
                          onChangeCommitted={(_e, val) => {
                            const num = Array.isArray(val) ? val[0] : val;
                            handlePatchBus(bus.id, { gainDb: num }, true);
                          }}
                          sx={getCompactHorizontalSliderSx(
                            bus.muted ? DECK_COLORS.red : accent
                          )}
                        />
                        <MiniSignalBar
                          leftDb={meter.peakLeftDb}
                          rightDb={meter.peakRightDb}
                        />
                      </Box>
                    )}

                    {renderMidiControl(
                      {
                        kind: "mixer.bus.gain",
                        busId: bus.id,
                        label: `${bus.id} ${bus.name}`,
                      },
                      `${bus.id} ${bus.name}`,
                      true
                    )}

                    <Tooltip
                      title={getTriggerTooltipTitle(
                        `${bus.id} ${bus.name} · Mute`,
                        { kind: "mixer.bus.mute", busId: bus.id }
                      )}
                      placement="top"
                    >
                    <ButtonBase
                      data-testid={`bus-mute-${bus.id}`}
                      onClick={() =>
                        handlePatchBus(bus.id, { muted: !bus.muted }, true)
                      }
                      sx={{
                        height: 26,
                        width: "100%",
                        mt: "auto",
                        borderRadius: "6px",
                        fontSize: "0.62rem",
                        fontWeight: 800,
                        letterSpacing: "0.05em",
                        color: bus.muted ? "#fff" : "#cbd5e1",
                        bgcolor: bus.muted ? DECK_COLORS.red : "#0d203c",
                        border: `1px solid ${
                          bus.muted
                            ? DECK_COLORS.red
                            : "rgba(147, 197, 253, 0.16)"
                        }`,
                        transition: "all 120ms ease",
                        ...getMidiTriggerOutlineSx({
                          kind: "mixer.bus.mute",
                          busId: bus.id,
                        }),
                      }}
                    >
                      {bus.muted ? "MUTED" : "MUTE"}
                    </ButtonBase>
                    </Tooltip>
                  </Paper>
                );
              }

              return (
                <Paper
                  key={bus.id}
                  elevation={0}
                  data-testid={`mixer-bus-${bus.id}`}
                  sx={{
                    width: 138,
                    flexShrink: 0,
                    px: 0.9,
                    py: 1.15,
                    borderRadius: "12px",
                    bgcolor: "#122a4d",
                    border: `1px solid ${
                      bus.muted ? "rgba(244, 63, 94, 0.45)" : alpha(accent, 0.35)
                    }`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 0.85,
                    backgroundImage: "none",
                  }}
                >
                  <Tooltip
                    title={BUS_HINTS[bus.id] ?? "Output Bus"}
                    placement="top"
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.4 }}>
                        <Chip
                          size="small"
                          label={bus.id}
                          sx={{
                            height: 18,
                            fontSize: "0.58rem",
                            fontWeight: 900,
                            bgcolor: accent,
                            color: "#071122",
                            flexShrink: 0,
                            "& .MuiChip-label": { px: 0.45 },
                          }}
                        />
                        <Typography
                          variant="subtitle2"
                          noWrap
                          sx={{
                            flexGrow: 1,
                            minWidth: 0,
                            color: "#f8fafc",
                            fontWeight: 800,
                            fontSize: "0.7rem",
                            lineHeight: 1.2,
                          }}
                        >
                          {bus.name}
                        </Typography>
                        <Tooltip title="Minimize bus">
                          <IconButton
                            size="small"
                            data-testid={`toggle-collapse-bus-${bus.id}`}
                            aria-label={`Collapse ${bus.name}`}
                            onClick={() => handleToggleBusCollapsed(bus.id)}
                            sx={{
                              width: 16,
                              height: 16,
                              p: 0,
                              flexShrink: 0,
                              borderRadius: "4px",
                              color: "#94a3b8",
                              opacity: 0.6,
                              "&:hover": {
                                opacity: 1,
                                color: "#f8fafc",
                                bgcolor: "rgba(148, 163, 184, 0.16)",
                              },
                            }}
                          >
                            <UnfoldLessRoundedIcon
                              sx={{ fontSize: 13, transform: "rotate(90deg)" }}
                            />
                          </IconButton>
                        </Tooltip>
                      </Box>
                      <Typography
                        variant="caption"
                        noWrap
                        sx={{
                          color: "#8ca6c9",
                          fontSize: "0.6rem",
                          display: "block",
                          mt: 0.35,
                          lineHeight: 1.2,
                        }}
                      >
                        {BUS_SHORT_HINTS[bus.id] ?? "Output Bus"}
                      </Typography>
                    </Box>
                  </Tooltip>

                  <Tooltip
                    title={bus.deviceName || "Select output device"}
                    placement="top"
                  >
                    <FormControl fullWidth size="small">
                      <Select
                        displayEmpty
                        value={bus.deviceName}
                        inputProps={{ "aria-label": `${bus.id} Output Device` }}
                        renderValue={(value) =>
                          value ? (
                            value
                          ) : (
                            <Typography
                              component="span"
                              sx={{ color: "#7c98be", fontSize: "0.68rem" }}
                            >
                              Output...
                            </Typography>
                          )
                        }
                        onChange={(e) => {
                          const name = e.target.value;
                          const match = fallbackOutputDevices.find(
                            (d) => d.name === name
                          );
                          handlePatchBus(
                            bus.id,
                            {
                              deviceName: name,
                              deviceType: match?.type ?? bus.deviceType,
                            },
                            true
                          );
                        }}
                        sx={{
                          ...COMPACT_SELECT_SX,
                          bgcolor: "#0d203c",
                          fontSize: "0.68rem",
                        }}
                      >
                        <MenuItem value="">
                          <em>None</em>
                        </MenuItem>
                        {fallbackOutputDevices.map((d) => (
                          <MenuItem key={`${d.type}:${d.name}`} value={d.name}>
                            {d.name}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </Tooltip>

                  {/* Gain & Meter Module (Vertical Well or Compact Inline Bar) */}
                  {showOutputFaders ? (
                    <Box
                      sx={{
                        bgcolor: "#0a1932",
                        borderRadius: "10px",
                        border: "1px solid rgba(147, 197, 253, 0.12)",
                        px: 0.75,
                        py: 0.75,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 0.75,
                        flexGrow: 1,
                      }}
                    >
                      <Tooltip title="Double-click to reset 0.0 dB" placement="top">
                        <Box
                          onDoubleClick={() =>
                            handlePatchBus(bus.id, { gainDb: 0 }, true)
                          }
                          sx={{
                            width: "100%",
                            py: 0.25,
                            borderRadius: "5px",
                            bgcolor: DECK_COLORS.oled,
                            border: "1px solid rgba(147, 197, 253, 0.16)",
                            textAlign: "center",
                            cursor: "pointer",
                            userSelect: "none",
                          }}
                        >
                          <Typography
                            className="font-mono"
                            sx={{
                              fontSize: "0.66rem",
                              fontWeight: 700,
                              color: bus.muted ? DECK_COLORS.red : accent,
                              lineHeight: 1.25,
                            }}
                          >
                            {formatGainDb(bus.gainDb)}
                          </Typography>
                        </Box>
                      </Tooltip>

                      <Box
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 0.75,
                          flexGrow: 1,
                          width: "100%",
                          py: 0.25,
                        }}
                      >
                        <MixerMeter
                          leftDb={meter.peakLeftDb}
                          rightDb={meter.peakRightDb}
                          height={286}
                        />
                        <FaderScale height={286} />
                        <Slider
                          orientation="vertical"
                          min={-60}
                          max={12}
                          step={0.5}
                          value={bus.gainDb}
                          aria-label={`${bus.id} Gain`}
                          onDoubleClick={() =>
                            handlePatchBus(bus.id, { gainDb: 0 }, true)
                          }
                          onChange={(_e, val) => {
                            const num = Array.isArray(val) ? val[0] : val;
                            handlePatchBus(bus.id, { gainDb: num }, false);
                          }}
                          onChangeCommitted={(_e, val) => {
                            const num = Array.isArray(val) ? val[0] : val;
                            handlePatchBus(bus.id, { gainDb: num }, true);
                          }}
                          sx={getFaderSliderSx(
                            bus.muted ? DECK_COLORS.red : accent,
                            286
                          )}
                        />
                      </Box>
                    </Box>
                  ) : (
                    <Box
                      sx={{
                        bgcolor: "#0a1932",
                        borderRadius: "8px",
                        border: "1px solid rgba(147, 197, 253, 0.12)",
                        px: 0.75,
                        py: 0.5,
                        display: "flex",
                        flexDirection: "column",
                        gap: 0.35,
                        minWidth: 0,
                      }}
                    >
                      <Tooltip title="Double-click to reset 0.0 dB" placement="top">
                        <Box
                          onDoubleClick={() =>
                            handlePatchBus(bus.id, { gainDb: 0 }, true)
                          }
                          sx={{
                            width: "100%",
                            py: 0.2,
                            borderRadius: "4px",
                            bgcolor: DECK_COLORS.oled,
                            border: "1px solid rgba(147, 197, 253, 0.16)",
                            textAlign: "center",
                            cursor: "pointer",
                            userSelect: "none",
                          }}
                        >
                          <Typography
                            className="font-mono"
                            sx={{
                              fontSize: "0.6rem",
                              fontWeight: 700,
                              color: bus.muted ? DECK_COLORS.red : accent,
                              lineHeight: 1.2,
                            }}
                          >
                            {formatGainDb(bus.gainDb)}
                          </Typography>
                        </Box>
                      </Tooltip>
                      <Slider
                        min={-60}
                        max={12}
                        step={0.5}
                        value={bus.gainDb}
                        aria-label={`${bus.id} Gain`}
                        onDoubleClick={() =>
                          handlePatchBus(bus.id, { gainDb: 0 }, true)
                        }
                        onChange={(_e, val) => {
                          const num = Array.isArray(val) ? val[0] : val;
                          handlePatchBus(bus.id, { gainDb: num }, false);
                        }}
                        onChangeCommitted={(_e, val) => {
                          const num = Array.isArray(val) ? val[0] : val;
                          handlePatchBus(bus.id, { gainDb: num }, true);
                        }}
                        sx={getCompactHorizontalSliderSx(
                          bus.muted ? DECK_COLORS.red : accent
                        )}
                      />
                      <MiniSignalBar
                        leftDb={meter.peakLeftDb}
                        rightDb={meter.peakRightDb}
                      />
                    </Box>
                  )}

                  {renderMidiControl(
                    {
                      kind: "mixer.bus.gain",
                      busId: bus.id,
                      label: `${bus.id} ${bus.name}`,
                    },
                    `${bus.id} ${bus.name}`,
                    false
                  )}

                  <Tooltip
                    title={getTriggerTooltipTitle(
                      `${bus.id} ${bus.name} · Mute`,
                      { kind: "mixer.bus.mute", busId: bus.id }
                    )}
                    placement="top"
                  >
                  <ButtonBase
                    data-testid={`bus-mute-${bus.id}`}
                    onClick={() =>
                      handlePatchBus(bus.id, { muted: !bus.muted }, true)
                    }
                    sx={{
                      height: 26,
                      mt: "auto",
                      borderRadius: "6px",
                      fontSize: "0.64rem",
                      fontWeight: 800,
                      letterSpacing: "0.05em",
                      color: bus.muted ? "#fff" : "#cbd5e1",
                      bgcolor: bus.muted ? DECK_COLORS.red : "#0d203c",
                      border: `1px solid ${
                        bus.muted
                          ? DECK_COLORS.red
                          : "rgba(147, 197, 253, 0.16)"
                      }`,
                      transition: "all 120ms ease",
                      ...getMidiTriggerOutlineSx({
                        kind: "mixer.bus.mute",
                        busId: bus.id,
                      }),
                    }}
                  >
                    {bus.muted ? "MUTED" : "MUTE"}
                  </ButtonBase>
                  </Tooltip>
                </Paper>
              );
            })}
          </Box>
        </Box>
      </Box>

      {/* Virtual Audio & App Routing Panel */}
      <Paper
        elevation={0}
        data-testid="virtual-audio-panel"
        sx={{
          px: 2,
          py: 1.15,
          borderRadius: "12px",
          bgcolor: "#122a4d",
          border: `1px solid ${DECK_COLORS.border}`,
          backgroundImage: "none",
        }}
      >
        <Box
          onClick={() => setVirtualPanelOpen((prev) => !prev)}
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            cursor: "pointer",
            userSelect: "none",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <CableRoundedIcon sx={{ fontSize: 18, color: DECK_COLORS.yellow }} />
            <Typography variant="subtitle2" sx={{ color: "#f8fafc", fontWeight: 800 }}>
              Virtual Audio &amp; App Routing
            </Typography>
            <Chip
              size="small"
              label={
                ducksDriverInstalled
                  ? "Ducks VAC Installed"
                  : installerStatus?.packageFound &&
                    (installerStatus.packageSignature === "microsoft" ||
                      installerStatus.testSigningEnabled)
                  ? "Ready to Install"
                  : installerStatus?.packageFound &&
                    installerStatus.packageSignature === "test"
                  ? "Test Signing Needed"
                  : virtualStatus && virtualStatus.detectedVirtualDevices.length > 0
                  ? `${virtualStatus.detectedVirtualDevices.length} Virtual Devices`
                  : "No Virtual Driver Yet"
              }
              sx={{
                height: 20,
                fontSize: "0.64rem",
                fontWeight: 700,
                bgcolor: ducksDriverInstalled
                  ? "rgba(34, 197, 94, 0.16)"
                  : "rgba(255, 212, 59, 0.14)",
                color: ducksDriverInstalled
                  ? DECK_COLORS.ledGreen
                  : DECK_COLORS.yellowLight,
                border: `1px solid ${
                  ducksDriverInstalled
                    ? "rgba(34, 197, 94, 0.35)"
                    : "rgba(255, 212, 59, 0.3)"
                }`,
              }}
            />
          </Box>
          {virtualPanelOpen ? (
            <ExpandLessRoundedIcon sx={{ color: "#94a3b8" }} />
          ) : (
            <ExpandMoreRoundedIcon sx={{ color: "#94a3b8" }} />
          )}
        </Box>

        <Collapse in={virtualPanelOpen}>
          <Box sx={{ mt: 1.75, display: "flex", flexDirection: "column", gap: 1.5 }}>
            {virtualStatus?.detectedVirtualDevices &&
              virtualStatus.detectedVirtualDevices.length > 0 && (
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                  {virtualStatus.detectedVirtualDevices.map((dev) => (
                    <Chip
                      key={dev}
                      size="small"
                      label={dev}
                      sx={{
                        fontSize: "0.68rem",
                        bgcolor: "#0d203c",
                        color: "#bfdbfe",
                        border: "1px solid rgba(147, 197, 253, 0.2)",
                      }}
                    />
                  ))}
                </Box>
              )}

            <Typography variant="caption" sx={{ color: "#cbd5e1" }}>
              Route a running app directly to a virtual playback device or use the native{" "}
              <code>Ducks Microphone</code>, <code>Ducks Game</code>, <code>Ducks Chat</code>,{" "}
              <code>Ducks Media</code>, and <code>Ducks Stream</code> endpoints.
            </Typography>

            {/* Driver Install / Recommended Routing Controls */}
            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                gap: 1.25,
                alignItems: "center",
              }}
            >
              {ducksDriverInstalled ? (
                <>
                  <Button
                    size="small"
                    variant="contained"
                    data-testid="virtual-apply-recommended"
                    onClick={() => {
                      const nextBuses = mixer.buses.map((bus) => {
                        if (bus.id === "B1") {
                          return {
                            ...bus,
                            deviceType: DUCKS_VIRTUAL_DEVICE_TYPE,
                            deviceName: "Ducks Microphone",
                          };
                        }
                        if (bus.id === "B2") {
                          return {
                            ...bus,
                            deviceType: DUCKS_VIRTUAL_DEVICE_TYPE,
                            deviceName: "Ducks Stream",
                          };
                        }
                        return bus;
                      });
                      dispatch(
                        updateMixerBus({
                          id: "B1",
                          patch: {
                            deviceType: DUCKS_VIRTUAL_DEVICE_TYPE,
                            deviceName: "Ducks Microphone",
                          },
                        })
                      );
                      dispatch(
                        updateMixerBus({
                          id: "B2",
                          patch: {
                            deviceType: DUCKS_VIRTUAL_DEVICE_TYPE,
                            deviceName: "Ducks Stream",
                          },
                        })
                      );
                      schedulePushMixerState(
                        buildNextState(mixer.strips, nextBuses),
                        true
                      );
                      setDriverActionResult({
                        ok: true,
                        code: "ROUTED",
                        message: "Mapped B1 -> Ducks Microphone and B2 -> Ducks Stream.",
                      });
                    }}
                    sx={{
                      bgcolor: "#2979ff",
                      fontWeight: 700,
                      textTransform: "none",
                      borderRadius: "8px",
                    }}
                  >
                    Apply Recommended Routing
                  </Button>
                  {window.ducksApi?.virtualDriver?.uninstall && (
                    <Button
                      size="small"
                      variant="outlined"
                      color="error"
                      disabled={driverActionBusy}
                      data-testid="virtual-driver-uninstall"
                      onClick={() => {
                        setDriverActionBusy(true);
                        setDriverActionResult(null);
                        void window.ducksApi?.virtualDriver
                          ?.uninstall()
                          .then(async (res) => {
                            setDriverActionResult(res);
                            await refreshInstallerStatus();
                            if (ducks.isRunning) {
                              await refreshDevicesAndApps();
                            }
                          })
                          .finally(() => setDriverActionBusy(false));
                      }}
                      sx={{
                        fontWeight: 700,
                        textTransform: "none",
                        borderRadius: "8px",
                      }}
                    >
                      Uninstall Driver
                    </Button>
                  )}
                </>
              ) : installerStatus?.packageFound &&
                (installerStatus.packageSignature === "microsoft" ||
                  installerStatus.testSigningEnabled) ? (
                <Button
                  size="small"
                  variant="contained"
                  disabled={driverActionBusy}
                  data-testid="virtual-driver-install"
                  onClick={() => {
                    setDriverActionBusy(true);
                    setDriverActionResult(null);
                    void window.ducksApi?.virtualDriver
                      ?.install()
                      .then(async (res) => {
                        setDriverActionResult(res);
                        await refreshInstallerStatus();
                        if (ducks.isRunning) {
                          await refreshDevicesAndApps();
                        }
                      })
                      .finally(() => setDriverActionBusy(false));
                  }}
                  sx={{
                    bgcolor: DECK_COLORS.green,
                    fontWeight: 700,
                    textTransform: "none",
                    borderRadius: "8px",
                  }}
                >
                  {driverActionBusy
                    ? "Installing..."
                    : "Install Ducks Virtual Driver"}
                </Button>
              ) : null}
            </Box>

            {!ducksDriverInstalled &&
              installerStatus?.packageFound &&
              installerStatus.packageSignature === "test" &&
              !installerStatus.testSigningEnabled && (
                <Alert
                  severity="info"
                  sx={{
                    borderRadius: "8px",
                    bgcolor: "rgba(41, 121, 255, 0.14)",
                    color: "#e2e8f0",
                  }}
                >
                  A test-signed developer build of <code>ducks_vac.sys</code> was found.
                  For local/VM testing enable Windows Test Signing, or use a Microsoft-signed
                  release build for Secure Boot PCs.
                </Alert>
              )}

            {driverActionResult && (
              <Alert
                severity={driverActionResult.ok ? "success" : "warning"}
                onClose={() => setDriverActionResult(null)}
                sx={{
                  borderRadius: "8px",
                  bgcolor: driverActionResult.ok
                    ? "rgba(34, 197, 94, 0.14)"
                    : "rgba(245, 158, 11, 0.14)",
                  color: "#f1f5f9",
                }}
              >
                {driverActionResult.message}
              </Alert>
            )}

            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                gap: 1.25,
                alignItems: "center",
              }}
            >
              <FormControl size="small" sx={{ minWidth: 200 }}>
                <InputLabel sx={{ color: "#94a3b8", fontSize: "0.75rem" }}>
                  App
                </InputLabel>
                <Select
                  label="App"
                  value={routeAppPid}
                  onChange={(e) => setRouteAppPid(e.target.value)}
                  sx={{ bgcolor: "#0d203c", color: "#f8fafc", borderRadius: "8px" }}
                >
                  {mixer.runningApps.map((app) => (
                    <MenuItem key={app.pid} value={String(app.pid)}>
                      {app.displayName} ({app.processName})
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <FormControl size="small" sx={{ minWidth: 220 }}>
                <InputLabel sx={{ color: "#94a3b8", fontSize: "0.75rem" }}>
                  Target Output Device
                </InputLabel>
                <Select
                  label="Target Output Device"
                  value={routeDeviceName}
                  onChange={(e) => setRouteDeviceName(e.target.value)}
                  sx={{ bgcolor: "#0d203c", color: "#f8fafc", borderRadius: "8px" }}
                >
                  {fallbackOutputDevices.map((d) => (
                    <MenuItem key={`${d.type}:${d.name}`} value={d.name}>
                      {d.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <Button
                size="small"
                variant="contained"
                disabled={!ducks.isRunning || !routeAppPid || !routeDeviceName}
                onClick={() => {
                  void services.audio
                    .RouteAppToDevice({
                      pid: Number(routeAppPid),
                      deviceName: routeDeviceName,
                    })
                    .then((res) => setRouteMessage(res.message))
                    .catch((err) => setRouteMessage(String(err)));
                }}
                sx={{
                  bgcolor: "#2979ff",
                  fontWeight: 700,
                  textTransform: "none",
                  borderRadius: "8px",
                }}
              >
                Route App
              </Button>
            </Box>

            {routeMessage && (
              <Alert
                severity="info"
                onClose={() => setRouteMessage(null)}
                sx={{
                  borderRadius: "8px",
                  bgcolor: "rgba(41, 121, 255, 0.14)",
                  color: "#e2e8f0",
                }}
              >
                {routeMessage}
              </Alert>
            )}
          </Box>
        </Collapse>
      </Paper>
    </Box>
  );
};

export default Mixer;
