import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import DownloadRoundedIcon from "@mui/icons-material/DownloadRounded";
import HelpOutlineRoundedIcon from "@mui/icons-material/HelpOutlineRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import SyncRoundedIcon from "@mui/icons-material/SyncRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  FormControl,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Tooltip,
  Typography,
} from "@mui/material";
import ExpandLessRoundedIcon from "@mui/icons-material/ExpandLessRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import { useMemo, useState } from "react";
import {
  buildWindowsDefaultRecommendations,
  detectVirtualAudioSetup,
  getWasapiInputDevices,
  getWasapiOutputDevices,
  inferActiveTopology,
  VB_CABLE_DOWNLOAD_URL,
} from "../core/audioRouting";
import { services } from "../store";
import { DECK_COLORS } from "../theme";
import type {
  VirtualDriverActionResult,
  VirtualDriverInstallerStatus,
} from "../types/ducksApi";
import type {
  AudioAppInfo,
  AudioDevice,
  MixerState,
  SystemDefaultAudioDevices,
  SystemDefaultAudioRole,
  VirtualDriverStatus,
} from "../types/models";
import SignalFlowDiagram from "./SignalFlowDiagram";

export interface WindowsAudioRoutingPanelProps {
  mode: "mixer" | "standalone";
  devices: AudioDevice[];
  mixerState?: MixerState;
  currentAudioDevice?: AudioDevice;
  runningApps?: AudioAppInfo[];
  virtualStatus?: VirtualDriverStatus | null;
  installerStatus?: VirtualDriverInstallerStatus | null;
  systemDefaults?: SystemDefaultAudioDevices | null;
  isEngineRunning: boolean;
  showPerAppRouting?: boolean;
  onRefresh?: () => void | Promise<void>;
  onSystemDefaultsChange?: (defaults: SystemDefaultAudioDevices) => void;
  onOpenSetupWizard?: () => void;
  onApplyDucksVacRecommended?: () => void;
  onInstallDucksVac?: () => void;
  onUninstallDucksVac?: () => void;
  driverActionBusy?: boolean;
  driverActionResult?: VirtualDriverActionResult | null;
  onClearDriverActionResult?: () => void;
}

const COMPACT_SELECT_SX = {
  bgcolor: "#0d203c",
  color: "#f8fafc",
  fontSize: "0.76rem",
  borderRadius: "8px",
  "& .MuiOutlinedInput-notchedOutline": {
    borderColor: "rgba(147, 197, 253, 0.22)",
  },
  "&:hover .MuiOutlinedInput-notchedOutline": {
    borderColor: "rgba(96, 165, 250, 0.45)",
  },
  "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
    borderColor: "#2979ff",
  },
};

export function openExternalUrl(url: string): void {
  if (window.ducksApi?.pluginStore?.openExternal) {
    void window.ducksApi.pluginStore.openExternal(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export function openWindowsSoundSettings(
  page: "sound" | "apps-volume" | "legacy" = "sound"
): void {
  if (window.ducksApi?.app?.openWindowsSoundSettings) {
    void window.ducksApi.app.openWindowsSoundSettings(page);
  }
}

const WindowsAudioRoutingPanel = ({
  mode,
  devices,
  mixerState,
  currentAudioDevice,
  runningApps = [],
  virtualStatus,
  installerStatus,
  systemDefaults,
  isEngineRunning,
  showPerAppRouting = false,
  onRefresh,
  onSystemDefaultsChange,
  onOpenSetupWizard,
  onApplyDucksVacRecommended,
  onInstallDucksVac,
  onUninstallDucksVac,
  driverActionBusy = false,
  driverActionResult,
  onClearDriverActionResult,
}: WindowsAudioRoutingPanelProps) => {
  const [busyRole, setBusyRole] = useState<string | null>(null);
  const [busyAppPid, setBusyAppPid] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{
    severity: "success" | "info" | "warning";
    message: string;
  } | null>(null);
  const [vmGuideOpen, setVmGuideOpen] = useState(false);

  const setup = useMemo(
    () => detectVirtualAudioSetup(devices, virtualStatus, installerStatus),
    [devices, virtualStatus, installerStatus]
  );

  const inferred = useMemo(
    () =>
      inferActiveTopology({
        mode,
        mixerState,
        currentAudioDevice,
        devices,
      }),
    [mode, mixerState, currentAudioDevice, devices]
  );

  const recommendations = useMemo(
    () =>
      buildWindowsDefaultRecommendations(
        {
          topology: inferred.topology,
          headphonesName: inferred.headphonesName,
          desktopPlaybackCableName: inferred.desktopCablePlaybackName,
          micCableRecordingName: inferred.micCableRecordingName,
          voicemeeterPlaybackName: inferred.voicemeeterPlaybackName,
          voicemeeterRecordingName: inferred.voicemeeterRecordingName,
        },
        systemDefaults
      ),
    [inferred, systemDefaults]
  );

  const wasapiOutputs = useMemo(() => getWasapiOutputDevices(devices), [devices]);
  const wasapiInputs = useMemo(() => getWasapiInputDevices(devices), [devices]);

  const roleRows: Array<{
    role: SystemDefaultAudioRole;
    label: string;
    current: string;
    options: AudioDevice[];
    rec?: (typeof recommendations)[number];
  }> = [
    {
      role: "SYSTEM_DEFAULT_PLAYBACK",
      label: "Default Playback",
      current: systemDefaults?.defaultPlayback ?? "",
      options: wasapiOutputs,
      rec: recommendations.find((r) => r.role === "SYSTEM_DEFAULT_PLAYBACK"),
    },
    {
      role: "SYSTEM_DEFAULT_COMMS_PLAYBACK",
      label: "Default Comms Playback",
      current: systemDefaults?.defaultCommsPlayback ?? "",
      options: wasapiOutputs,
    },
    {
      role: "SYSTEM_DEFAULT_RECORDING",
      label: "Default Recording (Mic)",
      current: systemDefaults?.defaultRecording ?? "",
      options: wasapiInputs,
      rec: recommendations.find((r) => r.role === "SYSTEM_DEFAULT_RECORDING"),
    },
    {
      role: "SYSTEM_DEFAULT_COMMS_RECORDING",
      label: "Default Comms Mic",
      current: systemDefaults?.defaultCommsRecording ?? "",
      options: wasapiInputs,
      rec: recommendations.find((r) => r.role === "SYSTEM_DEFAULT_COMMS_RECORDING"),
    },
  ];

  const mismatchedRecs = recommendations.filter(
    (r) => r.recommendedDevice && r.status === "mismatch"
  );

  const handleSetDefaultRole = async (
    role: SystemDefaultAudioRole,
    deviceName: string
  ) => {
    if (!deviceName || !isEngineRunning) return;
    setBusyRole(role);
    setFeedback(null);
    try {
      const res = await services.audio.SetSystemDefaultAudioDevice({
        role,
        deviceName,
      });
      if (res.defaults && onSystemDefaultsChange) {
        onSystemDefaultsChange(res.defaults);
      }
      setFeedback({
        severity: res.applied ? "success" : "warning",
        message: res.message,
      });
    } catch (err) {
      setFeedback({
        severity: "warning",
        message: `Could not update Windows default device: ${String(err)}`,
      });
    } finally {
      setBusyRole(null);
    }
  };

  const handleApplyAllRecommended = async () => {
    if (!isEngineRunning || mismatchedRecs.length === 0) return;
    setBusyRole("ALL");
    setFeedback(null);
    let lastDefaults: SystemDefaultAudioDevices | undefined;
    let appliedCount = 0;
    let lastError = "";
    try {
      for (const rec of mismatchedRecs) {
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
      if (lastDefaults && onSystemDefaultsChange) {
        onSystemDefaultsChange(lastDefaults);
      }
      setFeedback({
        severity: appliedCount === mismatchedRecs.length ? "success" : "warning",
        message:
          appliedCount === mismatchedRecs.length
            ? `Updated ${appliedCount} Windows default audio ${appliedCount === 1 ? "setting" : "settings"}.`
            : lastError || "Some Windows default audio settings could not be updated.",
      });
    } catch (err) {
      setFeedback({
        severity: "warning",
        message: `Could not apply Windows defaults: ${String(err)}`,
      });
    } finally {
      setBusyRole(null);
    }
  };

  const handleRouteApp = async (pid: number, deviceName: string) => {
    if (!isEngineRunning) return;
    setBusyAppPid(pid);
    setFeedback(null);
    try {
      const res = await services.audio.RouteAppToDevice({ pid, deviceName });
      setFeedback({
        severity: res.applied ? "success" : "warning",
        message: res.message,
      });
      if (onRefresh) {
        await onRefresh();
      }
    } catch (err) {
      setFeedback({
        severity: "warning",
        message: `Failed to route app audio: ${String(err)}`,
      });
    } finally {
      setBusyAppPid(null);
    }
  };

  return (
    <Box
      data-testid="windows-audio-routing-panel"
      sx={{ display: "flex", flexDirection: "column", gap: 1.75 }}
    >
      {/* Live Signal Flow Diagram */}
      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Typography
            variant="caption"
            sx={{
              color: "#93c5fd",
              fontWeight: 800,
              letterSpacing: "0.08em",
              fontSize: "0.66rem",
            }}
          >
            ACTIVE SIGNAL FLOW
          </Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            {onOpenSetupWizard && (
              <Button
                size="small"
                variant="outlined"
                startIcon={<AutoAwesomeRoundedIcon sx={{ fontSize: 14 }} />}
                onClick={onOpenSetupWizard}
                sx={{
                  py: 0.25,
                  px: 1,
                  fontSize: "0.7rem",
                  fontWeight: 700,
                  textTransform: "none",
                  borderRadius: "7px",
                  borderColor: "rgba(255, 212, 59, 0.38)",
                  color: DECK_COLORS.yellowLight,
                }}
              >
                Setup Wizard
              </Button>
            )}
            {onRefresh && (
              <Button
                size="small"
                variant="outlined"
                startIcon={<SyncRoundedIcon sx={{ fontSize: 14 }} />}
                disabled={!isEngineRunning}
                onClick={() => void onRefresh()}
                sx={{
                  py: 0.25,
                  px: 1,
                  fontSize: "0.7rem",
                  fontWeight: 700,
                  textTransform: "none",
                  borderRadius: "7px",
                  borderColor: "rgba(147, 197, 253, 0.25)",
                  color: "#dbeafe",
                }}
              >
                Refresh
              </Button>
            )}
          </Box>
        </Box>
        <SignalFlowDiagram
          topology={inferred.topology}
          micName={inferred.micName}
          headphonesName={inferred.headphonesName}
          desktopCablePlaybackName={inferred.desktopCablePlaybackName}
          desktopCableRecordingName={inferred.desktopCableRecordingName}
          micCablePlaybackName={inferred.micCablePlaybackName}
          micCableRecordingName={inferred.micCableRecordingName}
          includeSoundboard={inferred.includeSoundboard}
          voicemeeterRecordingName={inferred.voicemeeterRecordingName}
        />
      </Box>

      {feedback && (
        <Alert
          severity={feedback.severity}
          onClose={() => setFeedback(null)}
          sx={{
            borderRadius: "8px",
            bgcolor:
              feedback.severity === "success"
                ? "rgba(34, 197, 94, 0.14)"
                : feedback.severity === "warning"
                ? "rgba(245, 158, 11, 0.14)"
                : "rgba(41, 121, 255, 0.14)",
            color: "#f1f5f9",
          }}
        >
          {feedback.message}
        </Alert>
      )}

      {/* Windows Default Devices Card */}
      <Paper
        elevation={0}
        data-testid="windows-default-devices-card"
        sx={{
          p: 1.75,
          borderRadius: "10px",
          bgcolor: "#102544",
          border: "1px solid rgba(147, 197, 253, 0.16)",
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
            <Typography variant="subtitle2" sx={{ color: "#f8fafc", fontWeight: 700 }}>
              Windows Default Audio Devices
            </Typography>
            <Tooltip
              title="Syncs directly with Windows Settings → System → Sound and Control Panel → Sound. Communications devices are used by Discord, Zoom, and games set to 'Default'."
              placement="top"
            >
              <IconButton size="small" sx={{ color: "#94a3b8", p: 0.25 }} aria-label="Windows default devices help">
                <HelpOutlineRoundedIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>
          </Box>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            {mismatchedRecs.length > 0 && (
              <Button
                size="small"
                variant="contained"
                disabled={!isEngineRunning || busyRole !== null}
                data-testid="routing-apply-windows-defaults"
                onClick={() => void handleApplyAllRecommended()}
                sx={{
                  bgcolor: DECK_COLORS.yellow,
                  color: "#071122",
                  fontWeight: 800,
                  fontSize: "0.7rem",
                  textTransform: "none",
                  borderRadius: "7px",
                  "&:hover": { bgcolor: "#ffea70" },
                }}
              >
                {busyRole === "ALL" ? "Applying..." : "Apply Recommended"}
              </Button>
            )}
            <Button
              size="small"
              variant="text"
              endIcon={<OpenInNewRoundedIcon sx={{ fontSize: 13 }} />}
              onClick={() => openWindowsSoundSettings("sound")}
              sx={{
                fontSize: "0.7rem",
                fontWeight: 700,
                textTransform: "none",
                color: "#93c5fd",
              }}
            >
              Open Sound Settings
            </Button>
          </Box>
        </Box>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
            gap: 1.25,
          }}
        >
          {roleRows.map((row) => {
            const hasOption =
              row.current && row.options.some((d) => d.name === row.current);
            const value = hasOption ? row.current : row.current || "";
            return (
              <Box
                key={row.role}
                sx={{ display: "flex", flexDirection: "column", gap: 0.45 }}
              >
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 0.5,
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{ color: "#cbd5e1", fontWeight: 700, fontSize: "0.7rem" }}
                  >
                    {row.label}
                  </Typography>
                  {row.rec?.status === "matched" && (
                    <Chip
                      size="small"
                      icon={<CheckCircleRoundedIcon sx={{ fontSize: 12 }} />}
                      label="Matched"
                      sx={{
                        height: 18,
                        fontSize: "0.6rem",
                        fontWeight: 700,
                        bgcolor: "rgba(34, 197, 94, 0.14)",
                        color: DECK_COLORS.ledGreen,
                        border: "1px solid rgba(34, 197, 94, 0.35)",
                      }}
                    />
                  )}
                  {row.rec?.status === "mismatch" && row.rec.recommendedDevice && (
                    <Chip
                      size="small"
                      icon={<WarningAmberRoundedIcon sx={{ fontSize: 12 }} />}
                      label={`Use ${row.rec.recommendedDevice}`}
                      onClick={() =>
                        void handleSetDefaultRole(row.role, row.rec!.recommendedDevice)
                      }
                      sx={{
                        height: 18,
                        maxWidth: 190,
                        fontSize: "0.6rem",
                        fontWeight: 700,
                        bgcolor: "rgba(245, 158, 11, 0.16)",
                        color: "#fde68a",
                        border: "1px solid rgba(251, 191, 36, 0.4)",
                        cursor: "pointer",
                      }}
                    />
                  )}
                </Box>
                <FormControl fullWidth size="small" disabled={!isEngineRunning || busyRole !== null}>
                  <Select
                    displayEmpty
                    value={value}
                    inputProps={{ "aria-label": row.label }}
                    data-testid={`windows-default-select-${row.role}`}
                    onChange={(e) => {
                      const next = String(e.target.value);
                      if (next) {
                        void handleSetDefaultRole(row.role, next);
                      }
                    }}
                    renderValue={(selected) =>
                      selected ? (
                        selected
                      ) : (
                        <Typography component="span" sx={{ color: "#7c98be", fontSize: "0.74rem" }}>
                          {isEngineRunning ? "Unavailable" : "Start engine to view"}
                        </Typography>
                      )
                    }
                    sx={COMPACT_SELECT_SX}
                  >
                    {!hasOption && row.current && (
                      <MenuItem value={row.current}>{row.current}</MenuItem>
                    )}
                    {row.options.map((d) => (
                      <MenuItem key={`${row.role}:${d.name}`} value={d.name}>
                        {d.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Box>
            );
          })}
        </Box>
      </Paper>

      {/* Per-App Output Routing (mirrors Windows Volume Mixer) */}
      {showPerAppRouting && (
        <Paper
          elevation={0}
          data-testid="per-app-routing-card"
          sx={{
            p: 1.75,
            borderRadius: "10px",
            bgcolor: "#102544",
            border: "1px solid rgba(147, 197, 253, 0.16)",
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
              <Typography variant="subtitle2" sx={{ color: "#f8fafc", fontWeight: 700 }}>
                Per-App Output Routing
              </Typography>
              <Tooltip
                title="Mirrors Windows Settings → System → Sound → Volume mixer. Route a specific app to a virtual cable (like CABLE-A Input) so you can mix it in Ducks without hearing it twice."
                placement="top"
              >
                <IconButton size="small" sx={{ color: "#94a3b8", p: 0.25 }} aria-label="Per-app routing help">
                  <HelpOutlineRoundedIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>
            </Box>
            <Button
              size="small"
              variant="text"
              endIcon={<OpenInNewRoundedIcon sx={{ fontSize: 13 }} />}
              onClick={() => openWindowsSoundSettings("apps-volume")}
              sx={{
                fontSize: "0.7rem",
                fontWeight: 700,
                textTransform: "none",
                color: "#93c5fd",
              }}
            >
              Open Volume Mixer
            </Button>
          </Box>

          {runningApps.length === 0 ? (
            <Typography variant="caption" sx={{ color: "#94a3b8" }}>
              {isEngineRunning
                ? "No active audio apps detected yet. Start playing audio in an app and click Refresh."
                : "Start the audio engine to view and route running apps."}
            </Typography>
          ) : (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 0.85 }}>
              {runningApps.map((app) => {
                const persisted = app.persistedOutputDevice ?? "";
                const hasPersistedOpt =
                  !persisted || wasapiOutputs.some((d) => d.name === persisted);
                return (
                  <Box
                    key={app.pid}
                    data-testid={`per-app-route-row-${app.pid}`}
                    sx={{
                      display: "grid",
                      gridTemplateColumns: { xs: "1fr", sm: "minmax(0, 1fr) 260px" },
                      alignItems: "center",
                      gap: 1,
                      p: 1,
                      borderRadius: "8px",
                      bgcolor: "#0a1932",
                      border: "1px solid rgba(147, 197, 253, 0.12)",
                    }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography
                        variant="body2"
                        noWrap
                        sx={{ color: "#f8fafc", fontWeight: 700, fontSize: "0.8rem" }}
                      >
                        {app.displayName}
                      </Typography>
                      <Typography
                        variant="caption"
                        noWrap
                        sx={{ color: "#94a3b8", display: "block", fontSize: "0.68rem" }}
                      >
                        {app.processName}
                        {app.currentOutputDevice
                          ? ` • Playing on: ${app.currentOutputDevice}`
                          : ""}
                      </Typography>
                    </Box>
                    <FormControl
                      fullWidth
                      size="small"
                      disabled={!isEngineRunning || busyAppPid === app.pid}
                    >
                      <Select
                        displayEmpty
                        value={persisted}
                        inputProps={{ "aria-label": `Output device for ${app.displayName}` }}
                        data-testid={`per-app-route-select-${app.pid}`}
                        onChange={(e) => {
                          void handleRouteApp(app.pid, String(e.target.value));
                        }}
                        renderValue={(val) =>
                          val ? (
                            val
                          ) : (
                            <Typography component="span" sx={{ color: "#cbd5e1", fontSize: "0.75rem" }}>
                              System Default
                            </Typography>
                          )
                        }
                        sx={COMPACT_SELECT_SX}
                      >
                        <MenuItem value="">
                          <em>System Default</em>
                        </MenuItem>
                        {!hasPersistedOpt && persisted && (
                          <MenuItem value={persisted}>{persisted}</MenuItem>
                        )}
                        {wasapiOutputs.map((d) => (
                          <MenuItem key={`app-${app.pid}:${d.name}`} value={d.name}>
                            {d.name}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </Box>
                );
              })}
            </Box>
          )}
        </Paper>
      )}

      {/* No Virtual Cable Helper (only shown when no VB-CABLE and no Ducks VAC) */}
      {!setup.hasAnyVirtualCable && !setup.ducksVac.driverInstalled && !setup.hasVoicemeeter && (
        <Alert
          severity="info"
          data-testid="vb-cable-helper-card"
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
              {onRefresh && (
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => void onRefresh()}
                  disabled={!isEngineRunning}
                  sx={{ textTransform: "none", fontWeight: 700, whiteSpace: "nowrap" }}
                >
                  Re-scan
                </Button>
              )}
            </Box>
          }
          sx={{
            borderRadius: "10px",
            bgcolor: "rgba(41, 121, 255, 0.14)",
            color: "#e2e8f0",
            border: "1px solid rgba(96, 165, 250, 0.3)",
          }}
        >
          To send your processed microphone to Discord, Zoom, or OBS, Windows needs a
          virtual audio cable. Install free <strong>VB-CABLE</strong> (Microsoft-signed),
          then click <strong>Re-scan</strong>.
        </Alert>
      )}

      {/* Voicemeeter Insert Quick Guide (shown when Voicemeeter is detected) */}
      {setup.hasVoicemeeter && (
        <Paper
          elevation={0}
          sx={{
            px: 1.75,
            py: 1.15,
            borderRadius: "10px",
            bgcolor: "#102544",
            border: "1px solid rgba(255, 212, 59, 0.22)",
            backgroundImage: "none",
          }}
        >
          <Box
            onClick={() => setVmGuideOpen((prev) => !prev)}
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              cursor: "pointer",
              userSelect: "none",
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
              <TuneRoundedIcon sx={{ fontSize: 16, color: DECK_COLORS.yellow }} />
              <Typography variant="subtitle2" sx={{ color: "#f1f5f9", fontWeight: 700, fontSize: "0.82rem" }}>
                Voicemeeter Insert Setup Guide
              </Typography>
            </Box>
            {vmGuideOpen ? (
              <ExpandLessRoundedIcon sx={{ fontSize: 18, color: "#94a3b8" }} />
            ) : (
              <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: "#94a3b8" }} />
            )}
          </Box>
          <Collapse in={vmGuideOpen}>
            <Box
              component="ol"
              sx={{
                m: 0,
                mt: 1.25,
                pl: 2.25,
                display: "flex",
                flexDirection: "column",
                gap: 0.6,
                color: "#cbd5e1",
                fontSize: "0.8rem",
              }}
            >
              <li>
                In Voicemeeter, open <strong>Menu &rarr; System Settings / Options</strong>.
              </li>
              <li>
                Under <strong>PATCH INSERT (PRE-FX)</strong>, turn on <strong>in1 Left</strong> and{" "}
                <strong>in1 Right</strong> (blue).
              </li>
              <li>
                Keep Voicemeeter&apos;s built-in <strong>Denoiser at 0</strong> on Strip 1 for
                stereo L/R routing.
              </li>
              <li>
                Keep Windows Default Playback on <strong>Voicemeeter Input</strong> and Default
                Recording on <strong>Voicemeeter Out B1</strong>.
              </li>
            </Box>
          </Collapse>
        </Paper>
      )}

      {/* Ducks Virtual Driver Section — HIDDEN completely unless installed or cleanly installable */}
      {setup.ducksVac.showDucksVacUi && (
        <Paper
          elevation={0}
          data-testid="ducks-vac-controls"
          sx={{
            p: 1.75,
            borderRadius: "10px",
            bgcolor: "#102544",
            border: "1px solid rgba(34, 197, 94, 0.3)",
            display: "flex",
            flexDirection: "column",
            gap: 1.25,
            backgroundImage: "none",
          }}
        >
          <Typography variant="caption" sx={{ color: "#cbd5e1" }}>
            Native virtual endpoints: <code>Ducks Microphone</code>,{" "}
            <code>Ducks Game</code>, <code>Ducks Chat</code>, <code>Ducks Media</code>,
            and <code>Ducks Stream</code>.
          </Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
            {setup.ducksVac.driverInstalled ? (
              <>
                {onApplyDucksVacRecommended && (
                  <Button
                    size="small"
                    variant="contained"
                    data-testid="virtual-apply-recommended"
                    onClick={onApplyDucksVacRecommended}
                    sx={{
                      bgcolor: "#2979ff",
                      fontWeight: 700,
                      textTransform: "none",
                      borderRadius: "8px",
                    }}
                  >
                    Apply Recommended Routing
                  </Button>
                )}
                {onUninstallDucksVac && (
                  <Button
                    size="small"
                    variant="outlined"
                    color="error"
                    disabled={driverActionBusy}
                    data-testid="virtual-driver-uninstall"
                    onClick={onUninstallDucksVac}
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
            ) : (
              setup.ducksVac.canInstall &&
              onInstallDucksVac && (
                <Button
                  size="small"
                  variant="contained"
                  disabled={driverActionBusy}
                  data-testid="virtual-driver-install"
                  onClick={onInstallDucksVac}
                  sx={{
                    bgcolor: DECK_COLORS.green,
                    fontWeight: 700,
                    textTransform: "none",
                    borderRadius: "8px",
                  }}
                >
                  {driverActionBusy ? "Installing..." : "Install Ducks Virtual Driver"}
                </Button>
              )
            )}
          </Box>
          {driverActionResult && (
            <Alert
              severity={driverActionResult.ok ? "success" : "warning"}
              onClose={onClearDriverActionResult}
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
        </Paper>
      )}
    </Box>
  );
};

export default WindowsAudioRoutingPanel;
