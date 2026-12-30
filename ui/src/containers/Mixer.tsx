import AddRoundedIcon from "@mui/icons-material/AddRounded";
import AppsRoundedIcon from "@mui/icons-material/AppsRounded";
import CableRoundedIcon from "@mui/icons-material/CableRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import ExpandLessRoundedIcon from "@mui/icons-material/ExpandLessRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import LibraryMusicRoundedIcon from "@mui/icons-material/LibraryMusicRounded";
import MicRoundedIcon from "@mui/icons-material/MicRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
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
import { STARTER_PRESETS } from "../data/starterPresets";
import { upsertSavedGraph } from "../reducers/dashboard";
import { setAudioDevices } from "../reducers/ducks";
import { setEditGraph, setOwnedGraphName } from "../reducers/graph";
import {
  addMixerStrip,
  removeMixerStrip,
  setMixerEnabled,
  setRunningApps,
  toggleStripRoute,
  updateMixerBus,
  updateMixerStrip,
} from "../reducers/mixer";
import { services } from "../store";
import {
  selectDashboard,
  selectDucks,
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

function formatGainDb(db: number): string {
  if (db <= -60) return "-inf";
  if (Math.abs(db) < 0.05) return "0.0 dB";
  return `${db > 0 ? "+" : ""}${db.toFixed(1)} dB`;
}

const Mixer = () => {
  const mixer = useSelector(selectMixer, shallowEqual);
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
          await services.audio.CreateGraph({ graph });
        }
      }
    },
    [dashboard.graphs, ducks.isRunning]
  );

  const pushMixerState = useCallback(
    async (nextState: MixerState) => {
      setMixerError(null);
      try {
        if (nextState.enabled && ducks.isRunning) {
          await ensureGraphsUploaded(nextState.strips);
        }
        const res = await services.audio.SetMixerState({ state: nextState });
        if (res?.error?.reason) {
          setMixerError(res.error.reason);
        }
      } catch (err) {
        setMixerError(`Failed to update mixer: ${String(err)}`);
      }
    },
    [ducks.isRunning, ensureGraphsUploaded]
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
        void pushMixerState(nextState);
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
          void pushMixerState(latest);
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
      return;
    }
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
      },
      onError: () => {
        // Ignore stream cancellation noise on unmount/toggle.
      },
    });
    services.audio.StreamMixerMeters();
    return () => {
      services.audio.StreamMixerMetersStop();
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
    dispatch(updateMixerStrip({ id, patch }));
    const nextStrips = mixer.strips.map((s) =>
      s.id === id ? { ...s, ...patch } : s
    );
    schedulePushMixerState(buildNextState(nextStrips), immediate);
  };

  const handleToggleRoute = (stripId: string, busId: string) => {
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
    const preset = STARTER_PRESETS.find((p) => p.graph.id === graphId);
    if (preset) {
      dispatch(upsertSavedGraph(preset.graph));
    }
    handlePatchStrip(strip.id, { graphId }, true);
  };

  const handleEditStripGraph = (graphId: string) => {
    const graph =
      dashboard.graphs.find((g) => g.id === graphId) ??
      STARTER_PRESETS.find((p) => p.graph.id === graphId)?.graph;
    if (!graph) return;
    dispatch(upsertSavedGraph(graph));
    dispatch(setEditGraph(protoToGraph(graph)));
    dispatch(setOwnedGraphName(graph.id));
    navigate("/graph");
  };

  const handlePatchBus = (
    id: string,
    patch: Partial<MixerBusConfig>,
    immediate = true
  ) => {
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
    schedulePushMixerState(
      buildNextState(mixer.strips.filter((s) => s.id !== stripId)),
      true
    );
  };

  const mixerLive = ducks.isRunning && mixer.enabled;

  return (
    <Box
      data-testid="mixer-page"
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 2,
        px: { xs: 2, md: 3 },
        py: 2,
        minHeight: "100%",
      }}
    >
      {/* Header Bar */}
      <Paper
        elevation={0}
        sx={{
          px: 2.5,
          py: 1.5,
          borderRadius: "14px",
          bgcolor: "#1d3f73",
          border: `1px solid ${DECK_COLORS.border}`,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1.5,
          backgroundImage: "none",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
          <TuneRoundedIcon sx={{ color: DECK_COLORS.yellow, fontSize: 24 }} />
          <Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Typography variant="h6" sx={{ color: "#f8fafc", fontWeight: 800 }}>
                Studio Mixer
              </Typography>
              <Chip
                size="small"
                label={mixerLive ? "MIXER LIVE" : "STANDBY"}
                sx={{
                  height: 20,
                  fontSize: "0.62rem",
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
            <Typography variant="caption" sx={{ color: "#b6cbe6" }}>
              Multi-input routing, Windows per-app capture, per-strip Ducks DSP &amp; A1/A2/B1/B2 buses
            </Typography>
          </Box>
        </Box>

        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.25 }}>
          <Button
            size="small"
            variant="outlined"
            startIcon={<RefreshRoundedIcon />}
            onClick={() => void refreshDevicesAndApps()}
            disabled={isRefreshing || !ducks.isRunning}
            sx={{
              textTransform: "none",
              fontWeight: 700,
              borderRadius: "8px",
              borderColor: "rgba(147, 197, 253, 0.28)",
              color: "#dbeafe",
            }}
          >
            Refresh Devices &amp; Apps
          </Button>
          <Button
            size="small"
            variant="outlined"
            startIcon={<AddRoundedIcon />}
            onClick={handleAddStrip}
            disabled={mixer.strips.length >= 8}
            data-testid="mixer-add-strip"
            sx={{
              textTransform: "none",
              fontWeight: 700,
              borderRadius: "8px",
              borderColor: "rgba(255, 212, 59, 0.35)",
              color: DECK_COLORS.yellowLight,
            }}
          >
            Add Strip
          </Button>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 0.75,
              px: 1.5,
              py: 0.35,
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
                color: mixer.enabled ? DECK_COLORS.ledGreen : "#cbd5e1",
                letterSpacing: "0.04em",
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

      {/* Main Mixer Console: Input Strips + Master Buses */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1fr) auto" },
          gap: 2,
          alignItems: "stretch",
        }}
      >
        {/* Input Channel Strips */}
        <Box
          sx={{
            display: "flex",
            gap: 1.5,
            overflowX: "auto",
            pb: 1,
            alignItems: "stretch",
          }}
        >
          {mixer.strips.map((strip) => {
            const meter = meters.strips[strip.id] ?? {
              id: strip.id,
              peakLeftDb: -100,
              peakRightDb: -100,
              active: false,
            };

            return (
              <Paper
                key={strip.id}
                elevation={0}
                data-testid={`mixer-strip-${strip.id}`}
                sx={{
                  width: 212,
                  flexShrink: 0,
                  p: 1.5,
                  borderRadius: "14px",
                  bgcolor: "#1d3f73",
                  border: `1px solid ${
                    strip.solo
                      ? DECK_COLORS.yellow
                      : strip.muted
                      ? "rgba(244, 63, 94, 0.4)"
                      : DECK_COLORS.border
                  }`,
                  display: "flex",
                  flexDirection: "column",
                  gap: 1.15,
                  backgroundImage: "none",
                }}
              >
                {/* Strip Name & Remove */}
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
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
                      "& input": {
                        color: "#f8fafc",
                        fontWeight: 800,
                        fontSize: "0.86rem",
                        p: 0,
                      },
                    }}
                  />
                  {mixer.strips.length > 1 && (
                    <Tooltip title="Remove strip">
                      <IconButton
                        size="small"
                        aria-label={`Remove ${strip.name}`}
                        onClick={() => handleRemoveStrip(strip.id)}
                        sx={{ color: "#64748b", p: 0.35, "&:hover": { color: DECK_COLORS.red } }}
                      >
                        <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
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
                    borderRadius: "8px",
                    "& .MuiToggleButton-root": {
                      py: 0.35,
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      textTransform: "none",
                      color: "#94a3b8",
                      borderColor: "rgba(147, 197, 253, 0.16)",
                      gap: 0.4,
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
                    <MicRoundedIcon sx={{ fontSize: 13 }} />
                    Dev
                  </ToggleButton>
                  <ToggleButton
                    value="MIXER_SOURCE_APP"
                    data-testid={`strip-source-app-${strip.id}`}
                    aria-label="App"
                  >
                    <AppsRoundedIcon sx={{ fontSize: 13 }} />
                    App
                  </ToggleButton>
                  <ToggleButton
                    value="MIXER_SOURCE_SOUNDBOARD"
                    data-testid={`strip-source-soundboard-${strip.id}`}
                    aria-label="Sounds"
                  >
                    <LibraryMusicRoundedIcon sx={{ fontSize: 13 }} />
                    Sfx
                  </ToggleButton>
                </ToggleButtonGroup>

                {/* Source Picker */}
                {strip.sourceKind === "MIXER_SOURCE_SOUNDBOARD" ? (
                  <Box
                    sx={{
                      px: 1.25,
                      py: 1,
                      borderRadius: "8px",
                      bgcolor: "#102544",
                      border: "1px solid rgba(255, 212, 59, 0.25)",
                    }}
                  >
                    <Typography
                      variant="caption"
                      sx={{ color: DECK_COLORS.yellowLight, fontWeight: 700, display: "block" }}
                    >
                      Soundboard Bus
                    </Typography>
                    <Typography variant="caption" sx={{ color: "#94a3b8", fontSize: "0.66rem" }}>
                      Clips played in Sounds route here live
                    </Typography>
                  </Box>
                ) : strip.sourceKind === "MIXER_SOURCE_APP" ? (
                  <FormControl fullWidth size="small">
                    <InputLabel sx={{ color: "#94a3b8", fontSize: "0.75rem" }}>
                      Running App
                    </InputLabel>
                    <Select
                      label="Running App"
                      value={strip.appPid > 0 ? String(strip.appPid) : ""}
                      data-testid={`strip-app-select-${strip.id}`}
                      onChange={(e) => {
                        const pid = Number(e.target.value);
                        const app = mixer.runningApps.find((a) => a.pid === pid);
                        handlePatchStrip(
                          strip.id,
                          {
                            appPid: pid,
                            appName: app?.displayName ?? "",
                          },
                          true
                        );
                      }}
                      sx={{
                        bgcolor: "#102544",
                        color: "#f8fafc",
                        fontSize: "0.76rem",
                        borderRadius: "8px",
                      }}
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
                ) : (
                  <FormControl fullWidth size="small">
                    <InputLabel sx={{ color: "#94a3b8", fontSize: "0.75rem" }}>
                      Input Device
                    </InputLabel>
                    <Select
                      label="Input Device"
                      value={strip.deviceName}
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
                      sx={{
                        bgcolor: "#102544",
                        color: "#f8fafc",
                        fontSize: "0.76rem",
                        borderRadius: "8px",
                      }}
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
                )}

                {/* FX Chain Picker */}
                <Box sx={{ display: "flex", flexDirection: "column", gap: 0.6 }}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                    <FormControl fullWidth size="small">
                      <InputLabel sx={{ color: "#94a3b8", fontSize: "0.72rem" }}>
                        FX Chain
                      </InputLabel>
                      <Select
                        label="FX Chain"
                        value={strip.graphId}
                        data-testid={`strip-fx-select-${strip.id}`}
                        onChange={(e) =>
                          handleSelectFxChain(strip, e.target.value)
                        }
                        sx={{
                          bgcolor: "#102544",
                          color: "#f8fafc",
                          fontSize: "0.74rem",
                          borderRadius: "8px",
                        }}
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
                    {strip.graphId && (
                      <Tooltip title="Edit chain in Patchbay">
                        <IconButton
                          size="small"
                          aria-label="Edit FX chain"
                          onClick={() => handleEditStripGraph(strip.graphId)}
                          sx={{
                            color: "#bfdbfe",
                            bgcolor: "#102544",
                            borderRadius: "8px",
                            border: "1px solid rgba(147, 197, 253, 0.2)",
                          }}
                        >
                          <OpenInNewRoundedIcon sx={{ fontSize: 15 }} />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Box>
                  {strip.graphId && (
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
                        fontSize: "0.64rem",
                        fontWeight: 700,
                        bgcolor: strip.fxBypass
                          ? "rgba(245, 158, 11, 0.2)"
                          : "rgba(34, 197, 94, 0.16)",
                        color: strip.fxBypass ? "#fcd34d" : DECK_COLORS.ledGreen,
                        border: `1px solid ${
                          strip.fxBypass
                            ? "rgba(245, 158, 11, 0.45)"
                            : "rgba(34, 197, 94, 0.35)"
                        }`,
                      }}
                    />
                  )}
                </Box>

                {/* Bus Routing Matrix (A1 / A2 / B1 / B2) */}
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: 0.6,
                  }}
                >
                  {mixer.buses.map((bus) => {
                    const active = strip.routes.includes(bus.id);
                    const isMonitor = bus.id.startsWith("A");
                    const litColor = isMonitor
                      ? DECK_COLORS.yellow
                      : DECK_COLORS.ledGreen;
                    return (
                      <ButtonBase
                        key={bus.id}
                        data-testid={`route-${strip.id}-${bus.id}`}
                        onClick={() => handleToggleRoute(strip.id, bus.id)}
                        sx={{
                          py: 0.5,
                          borderRadius: "6px",
                          fontSize: "0.72rem",
                          fontWeight: 800,
                          letterSpacing: "0.06em",
                          color: active ? "#071122" : "#94a3b8",
                          bgcolor: active ? litColor : "#102544",
                          border: `1px solid ${
                            active ? litColor : "rgba(147, 197, 253, 0.18)"
                          }`,
                          boxShadow: active
                            ? `0 0 10px ${alpha(litColor, 0.45)}`
                            : "none",
                          transition: "all 120ms ease",
                        }}
                      >
                        {bus.id}
                      </ButtonBase>
                    );
                  })}
                </Box>

                {/* Gain Readout */}
                <Box
                  sx={{
                    py: 0.35,
                    borderRadius: "6px",
                    bgcolor: DECK_COLORS.oled,
                    border: "1px solid rgba(147, 197, 253, 0.16)",
                    textAlign: "center",
                  }}
                >
                  <Typography
                    className="font-mono"
                    sx={{
                      fontSize: "0.7rem",
                      fontWeight: 700,
                      color: strip.muted
                        ? DECK_COLORS.red
                        : DECK_COLORS.yellowLight,
                    }}
                  >
                    {formatGainDb(strip.gainDb)}
                  </Typography>
                </Box>

                {/* Meter + Vertical Fader */}
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 2.5,
                    py: 0.5,
                    flexGrow: 1,
                  }}
                >
                  <MixerMeter
                    leftDb={meter.peakLeftDb}
                    rightDb={meter.peakRightDb}
                    height={150}
                  />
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
                    sx={{
                      height: 150,
                      "& .MuiSlider-rail": {
                        width: 6,
                        bgcolor: DECK_COLORS.oled,
                        opacity: 1,
                      },
                      "& .MuiSlider-track": {
                        width: 6,
                        border: "none",
                        bgcolor: DECK_COLORS.blueLight,
                      },
                      "& .MuiSlider-thumb": {
                        width: 24,
                        height: 10,
                        borderRadius: "3px",
                        bgcolor: strip.muted
                          ? DECK_COLORS.red
                          : DECK_COLORS.yellow,
                      },
                    }}
                  />
                </Box>

                {/* Bottom Controls: MONO / SOLO / MUTE */}
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: "repeat(3, 1fr)",
                    gap: 0.6,
                  }}
                >
                  <ButtonBase
                    data-testid={`mono-${strip.id}`}
                    onClick={() =>
                      handlePatchStrip(strip.id, { mono: !strip.mono }, true)
                    }
                    sx={{
                      py: 0.5,
                      borderRadius: "6px",
                      fontSize: "0.64rem",
                      fontWeight: 800,
                      color: strip.mono ? "#071122" : "#cbd5e1",
                      bgcolor: strip.mono ? "#60a5fa" : "#102544",
                      border: `1px solid ${
                        strip.mono ? "#60a5fa" : "rgba(147, 197, 253, 0.16)"
                      }`,
                    }}
                  >
                    MONO
                  </ButtonBase>
                  <ButtonBase
                    data-testid={`solo-${strip.id}`}
                    onClick={() =>
                      handlePatchStrip(strip.id, { solo: !strip.solo }, true)
                    }
                    sx={{
                      py: 0.5,
                      borderRadius: "6px",
                      fontSize: "0.64rem",
                      fontWeight: 800,
                      color: strip.solo ? "#071122" : "#cbd5e1",
                      bgcolor: strip.solo ? DECK_COLORS.yellow : "#102544",
                      border: `1px solid ${
                        strip.solo
                          ? DECK_COLORS.yellow
                          : "rgba(147, 197, 253, 0.16)"
                      }`,
                    }}
                  >
                    SOLO
                  </ButtonBase>
                  <ButtonBase
                    data-testid={`mute-${strip.id}`}
                    onClick={() =>
                      handlePatchStrip(strip.id, { muted: !strip.muted }, true)
                    }
                    sx={{
                      py: 0.5,
                      borderRadius: "6px",
                      fontSize: "0.64rem",
                      fontWeight: 800,
                      color: strip.muted ? "#fff" : "#cbd5e1",
                      bgcolor: strip.muted ? DECK_COLORS.red : "#102544",
                      border: `1px solid ${
                        strip.muted
                          ? DECK_COLORS.red
                          : "rgba(147, 197, 253, 0.16)"
                      }`,
                    }}
                  >
                    MUTE
                  </ButtonBase>
                </Box>
              </Paper>
            );
          })}
        </Box>

        {/* Master Output Buses (A1, A2, B1, B2) */}
        <Box
          sx={{
            display: "flex",
            gap: 1.25,
            overflowX: "auto",
            pb: 1,
            pl: { xl: 1.5 },
            borderLeft: { xl: "1px solid rgba(147, 197, 253, 0.2)" },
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

            return (
              <Paper
                key={bus.id}
                elevation={0}
                data-testid={`mixer-bus-${bus.id}`}
                sx={{
                  width: 170,
                  flexShrink: 0,
                  p: 1.5,
                  borderRadius: "14px",
                  bgcolor: "#122a4d",
                  border: `1px solid ${
                    bus.muted ? "rgba(244, 63, 94, 0.4)" : alpha(accent, 0.35)
                  }`,
                  display: "flex",
                  flexDirection: "column",
                  gap: 1,
                  backgroundImage: "none",
                }}
              >
                <Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                    <Chip
                      size="small"
                      label={bus.id}
                      sx={{
                        height: 20,
                        fontSize: "0.68rem",
                        fontWeight: 900,
                        bgcolor: accent,
                        color: "#071122",
                      }}
                    />
                    <Typography
                      variant="subtitle2"
                      noWrap
                      sx={{ color: "#f8fafc", fontWeight: 700 }}
                    >
                      {bus.name}
                    </Typography>
                  </Box>
                  <Typography
                    variant="caption"
                    sx={{ color: "#94a3b8", fontSize: "0.64rem", display: "block", mt: 0.4 }}
                  >
                    {BUS_HINTS[bus.id] ?? "Output Bus"}
                  </Typography>
                </Box>

                <FormControl fullWidth size="small">
                  <InputLabel sx={{ color: "#94a3b8", fontSize: "0.72rem" }}>
                    Output Device
                  </InputLabel>
                  <Select
                    label="Output Device"
                    value={bus.deviceName}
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
                      bgcolor: "#0d203c",
                      color: "#f8fafc",
                      fontSize: "0.72rem",
                      borderRadius: "8px",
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

                <Box
                  sx={{
                    py: 0.35,
                    borderRadius: "6px",
                    bgcolor: DECK_COLORS.oled,
                    border: "1px solid rgba(147, 197, 253, 0.16)",
                    textAlign: "center",
                  }}
                >
                  <Typography
                    className="font-mono"
                    sx={{
                      fontSize: "0.7rem",
                      fontWeight: 700,
                      color: bus.muted ? DECK_COLORS.red : accent,
                    }}
                  >
                    {formatGainDb(bus.gainDb)}
                  </Typography>
                </Box>

                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 2,
                    py: 0.5,
                    flexGrow: 1,
                  }}
                >
                  <MixerMeter
                    leftDb={meter.peakLeftDb}
                    rightDb={meter.peakRightDb}
                    height={150}
                  />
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
                    sx={{
                      height: 150,
                      "& .MuiSlider-rail": {
                        width: 6,
                        bgcolor: DECK_COLORS.oled,
                        opacity: 1,
                      },
                      "& .MuiSlider-track": {
                        width: 6,
                        border: "none",
                        bgcolor: accent,
                      },
                      "& .MuiSlider-thumb": {
                        width: 24,
                        height: 10,
                        borderRadius: "3px",
                        bgcolor: bus.muted ? DECK_COLORS.red : accent,
                      },
                    }}
                  />
                </Box>

                <ButtonBase
                  data-testid={`bus-mute-${bus.id}`}
                  onClick={() =>
                    handlePatchBus(bus.id, { muted: !bus.muted }, true)
                  }
                  sx={{
                    py: 0.55,
                    borderRadius: "6px",
                    fontSize: "0.68rem",
                    fontWeight: 800,
                    color: bus.muted ? "#fff" : "#cbd5e1",
                    bgcolor: bus.muted ? DECK_COLORS.red : "#0d203c",
                    border: `1px solid ${
                      bus.muted
                        ? DECK_COLORS.red
                        : "rgba(147, 197, 253, 0.16)"
                    }`,
                  }}
                >
                  {bus.muted ? "MUTED" : "MUTE"}
                </ButtonBase>
              </Paper>
            );
          })}
        </Box>
      </Box>

      {/* Virtual Audio & App Routing Panel */}
      <Paper
        elevation={0}
        data-testid="virtual-audio-panel"
        sx={{
          p: 2,
          borderRadius: "14px",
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
