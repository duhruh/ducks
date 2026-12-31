import DnsIcon from "@mui/icons-material/Dns";
import LogoutIcon from "@mui/icons-material/Logout";
import MemoryIcon from "@mui/icons-material/Memory";
import SpeakerIcon from "@mui/icons-material/Speaker";
import SystemUpdateAltIcon from "@mui/icons-material/SystemUpdateAlt";
import { Box, Button, Chip, Paper, Tab, Tabs, TextField, Typography } from "@mui/material";
import { alpha, styled } from "@mui/material/styles";
import { useCallback, useEffect, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import AudioSettings from "../components/AudioSettings";
import DuckSettings from "../components/DuckSettings";
import { isCloudAccountsEnabled } from "../config/features";
import { logoutUser } from "../reducers/auth";
import {
  setAudioDevice,
  setAudioDevices,
} from "../reducers/ducks";
import {
  clearDucksLogs,
  setAudioEndpoint,
  setAuthEndpoint,
  setAutoStartEngine,
  setConfigPath,
  setEngineVariant,
  setExePath,
  setGraphEndpoint,
  setLaunchAtStartup,
  setStartMinimized,
} from "../reducers/settings";
import { services } from "../store";
import {
  selectDucks,
  selectMixer,
  selectSettings,
  useAppDispatch,
} from "../store/hooks";
import type { EngineDefaults, UpdateStatus } from "../types/ducksApi";

const SettingsShell = styled(Box)({
  flexGrow: 1,
  height: "100%",
  padding: "20px 24px",
  background: "#16325b",
  display: "flex",
  gap: "20px",
  boxSizing: "border-box",
  overflow: "hidden",
});

const NavPanel = styled(Paper)({
  width: 232,
  flexShrink: 0,
  display: "flex",
  flexDirection: "column",
  background: "#1d3f73",
  border: "1px solid rgba(147, 197, 253, 0.18)",
  borderRadius: "12px",
  padding: "12px",
  backgroundImage: "none",
});

const StudioTabs = styled(Tabs)({
  "& .MuiTabs-indicator": {
    left: 0,
    width: 3,
    borderRadius: "0 3px 3px 0",
    backgroundColor: "#ffd43b",
  },
  "& .MuiTab-root": {
    justifyContent: "flex-start",
    textTransform: "none",
    fontWeight: 600,
    fontSize: "0.86rem",
    minHeight: 42,
    borderRadius: "8px",
    color: "#94a3b8",
    marginBottom: 4,
    paddingLeft: 14,
    "&.Mui-selected": {
      color: "#f1f5f9",
      backgroundColor: "rgba(41, 121, 255, 0.14)",
    },
    "&:hover": {
      color: "#e2e8f0",
      backgroundColor: "rgba(148, 163, 184, 0.08)",
    },
  },
});

const fieldSx = {
  "& .MuiOutlinedInput-root": {
    bgcolor: "#102544",
    color: "#f8fafc",
    borderRadius: "8px",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    fontSize: "0.84rem",
    "& fieldset": {
      borderColor: "rgba(147, 197, 253, 0.2)",
    },
    "&:hover fieldset": {
      borderColor: "rgba(96, 165, 250, 0.5)",
    },
    "&.Mui-focused fieldset": {
      borderColor: "#2979ff",
    },
  },
  "& .MuiInputLabel-root": {
    color: "#b6cbe6",
  },
  "& .MuiInputLabel-root.MuiInputLabel-shrink": {
    backgroundColor: "#1d3f73",
    padding: "0 6px",
    marginLeft: "-4px",
    borderRadius: "4px",
    lineHeight: 1.2,
  },
};

const VALID_TABS = new Set([
  "/settings/ducks",
  "/settings/audio",
  "/settings/network",
  "/settings/updates",
]);

const LOCAL_VALID_TABS = new Set([
  "/settings/ducks",
  "/settings/audio",
  "/settings/updates",
]);

export interface SettingsProps {
  updateStatus?: UpdateStatus;
  onCheckForUpdates?: () => void;
  onOpenUpdateDialog?: () => void;
  onOpenSetupWizard?: () => void;
}

const Settings = ({
  updateStatus,
  onCheckForUpdates,
  onOpenUpdateDialog,
  onOpenSetupWizard,
}: SettingsProps = {}) => {
  const settings = useSelector(selectSettings, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);
  const mixer = useSelector(selectMixer, shallowEqual);
  const dispatch = useAppDispatch();
  const location = useLocation();
  const navigate = useNavigate();
  const [engineDefaults] = useState<EngineDefaults | null>(
    () => window.ducksApi?.process?.getDefaults?.() ?? null
  );
  const [isLoadingDevices, setIsLoadingDevices] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const cloudAccountsEnabled = isCloudAccountsEnabled();

  const validTabs = cloudAccountsEnabled ? VALID_TABS : LOCAL_VALID_TABS;
  const tabValue = validTabs.has(location.pathname)
    ? location.pathname
    : "/settings/audio";

  const onTabChange = (_event: React.SyntheticEvent, newValue: string) => {
    navigate(newValue);
  };

  const onLogout = () => {
    dispatch(logoutUser());
    navigate("/login");
  };

  const onListDevices = useCallback(async () => {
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
        // Ignore when no audio device is selected yet.
      }
    } catch (err) {
      setDeviceError(`Failed to list audio devices: ${String(err)}`);
    } finally {
      setIsLoadingDevices(false);
    }
  }, [dispatch]);

  const onSetAudioDevice = async (selection: {
    type: string;
    inputName?: string;
    outputName?: string;
    sampleRate?: number;
    bufferSize?: number;
  }) => {
    setDeviceError(null);
    const inputName = selection.inputName ?? "";
    const outputName = selection.outputName ?? "";
    const hasClockOverride =
      Boolean(selection.sampleRate && selection.sampleRate > 0) ||
      Boolean(selection.bufferSize && selection.bufferSize > 0);
    if (!hasClockOverride && (!selection.type || (!inputName && !outputName))) {
      dispatch(
        setAudioDevice({
          type: selection.type,
          name: "",
          inputDeviceName: "",
          outputDeviceName: "",
          bufferSize: 0,
          sampleRate: 0,
        })
      );
      return;
    }

    try {
      await services.audio.SetAudioDevice({
        input: {
          type: selection.type,
          name: inputName,
          ...(selection.sampleRate ? { sampleRate: selection.sampleRate } : {}),
          ...(selection.bufferSize ? { bufferSize: selection.bufferSize } : {}),
        },
        output: {
          type: selection.type,
          name: outputName,
          ...(selection.sampleRate ? { sampleRate: selection.sampleRate } : {}),
          ...(selection.bufferSize ? { bufferSize: selection.bufferSize } : {}),
        },
      });
      const response = await services.audio.CurrentAudioDevice();
      if (response.device) {
        dispatch(setAudioDevice(response.device));
      }
    } catch (err) {
      setDeviceError(`Failed to switch audio device: ${String(err)}`);
    }
  };

  useEffect(() => {
    if (
      location.pathname === "/settings/audio" &&
      ducks.isRunning &&
      ducks.audioDevices.length === 0 &&
      !isLoadingDevices
    ) {
      void onListDevices();
    }
  }, [location.pathname, ducks.isRunning, ducks.audioDevices.length, isLoadingDevices, onListDevices]);

  return (
    <SettingsShell>
      <NavPanel elevation={0}>
        <Typography
          variant="caption"
          sx={{
            fontWeight: 800,
            letterSpacing: "0.1em",
            color: "#64748b",
            px: 1.5,
            pt: 0.75,
            pb: 1.25,
          }}
        >
          PREFERENCES
        </Typography>

        <StudioTabs
          orientation="vertical"
          value={tabValue}
          onChange={onTabChange}
          aria-label="Settings navigation"
          sx={{ flexGrow: 1 }}
        >
          <Tab
            icon={<SpeakerIcon sx={{ fontSize: 18 }} />}
            iconPosition="start"
            label="Audio & Devices"
            data-testid="audio-settings"
            value="/settings/audio"
          />
          <Tab
            icon={<SystemUpdateAltIcon sx={{ fontSize: 18 }} />}
            iconPosition="start"
            label="Updates & About"
            data-testid="updates-settings"
            value="/settings/updates"
          />
          <Tab
            icon={<MemoryIcon sx={{ fontSize: 18 }} />}
            iconPosition="start"
            label="Advanced & Logs"
            data-testid="ducks-settings"
            value="/settings/ducks"
          />
          {cloudAccountsEnabled && (
            <Tab
              icon={<DnsIcon sx={{ fontSize: 18 }} />}
              iconPosition="start"
              label="Backend & Network"
              data-testid="network-settings"
              value="/settings/network"
            />
          )}
        </StudioTabs>

        {cloudAccountsEnabled && (
          <Button
            onClick={onLogout}
            data-testid="logout-settings"
            startIcon={<LogoutIcon />}
            fullWidth
            sx={{
              justifyContent: "flex-start",
              pl: 1.75,
              py: 1,
              mt: 1,
              borderRadius: "8px",
              textTransform: "none",
              fontWeight: 600,
              color: "#fb7185",
              bgcolor: alpha("#f43f5e", 0.08),
              border: `1px solid ${alpha("#f43f5e", 0.2)}`,
              "&:hover": {
                bgcolor: alpha("#f43f5e", 0.16),
                borderColor: alpha("#f43f5e", 0.4),
              },
            }}
          >
            Logout
          </Button>
        )}
      </NavPanel>

      <Box sx={{ flexGrow: 1, minWidth: 0, height: "100%", maxWidth: 980 }}>
        <Routes>
          <Route
            path="audio"
            element={
              <AudioSettings
                onListDevices={() => void onListDevices()}
                audioDevices={ducks.audioDevices}
                currentAudioDevice={ducks.currentAudioDevice}
                onSetAudioDevice={(selection) => void onSetAudioDevice(selection)}
                isEngineRunning={ducks.isRunning}
                isLoadingDevices={isLoadingDevices}
                deviceError={deviceError}
                onStartEngine={services.processRunner.start}
                onOpenSetupWizard={onOpenSetupWizard}
                mixerManaged={{
                  enabled: mixer.enabled,
                  primaryInputDevice:
                    mixer.strips.find(
                      (s) =>
                        s.sourceKind === "MIXER_SOURCE_DEVICE" &&
                        Boolean(s.deviceName)
                    )?.deviceName ?? "",
                  primaryOutputDevice:
                    mixer.buses.find((b) => Boolean(b.deviceName))
                      ?.deviceName ?? "",
                  onOpenMixer: () => navigate("/mixer"),
                }}
              />
            }
          />
          <Route
            path="ducks"
            element={
              <DuckSettings
                settings={settings}
                ducks={ducks}
                onClearDucksLogs={() => dispatch(clearDucksLogs())}
                onStart={services.processRunner.start}
                onStop={services.processRunner.stop}
                onRestart={services.processRunner.restart}
                updateProcessConfig={services.processRunner.setExecConfig}
                initializeClient={(endpoint) => {
                  void services.audio.initialize(endpoint);
                }}
                onSetExe={(exe) => dispatch(setExePath(exe))}
                onSetConfigPath={(cfg) => dispatch(setConfigPath(cfg))}
                onSelectEngineVariant={(variant) =>
                  dispatch(setEngineVariant(variant))
                }
                onSetAutoStartEngine={(enabled) => dispatch(setAutoStartEngine(enabled))}
                onSetLaunchAtStartup={(enabled) => {
                  dispatch(setLaunchAtStartup(enabled));
                  void window.ducksApi?.app?.setLoginItem({
                    openAtLogin: enabled,
                    startMinimized: Boolean(settings.ducks.startMinimized),
                  });
                }}
                onSetStartMinimized={(enabled) => {
                  dispatch(setStartMinimized(enabled));
                  void window.ducksApi?.app?.setLoginItem({
                    openAtLogin: Boolean(settings.ducks.launchAtStartup),
                    startMinimized: enabled,
                  });
                }}
                onSetAudioEndpoint={(ep) => dispatch(setAudioEndpoint(ep))}
                onSetAuthEndpoint={(ep) => {
                  dispatch(setAuthEndpoint(ep));
                  services.auth.setEndpoint(ep);
                }}
                onSetGraphEndpoint={(ep) => {
                  dispatch(setGraphEndpoint(ep));
                  services.graph.setEndpoint(ep);
                }}
              />
            }
          />
          {cloudAccountsEnabled && (
            <Route
              path="network"
              element={
                <Box sx={{ display: "flex", flexDirection: "column", gap: 2.25 }}>
                  <Paper
                    elevation={0}
                    sx={{
                      p: 2.5,
                      borderRadius: "12px",
                      bgcolor: "#1d3f73",
                      border: "1px solid rgba(147, 197, 253, 0.18)",
                      backgroundImage: "none",
                    }}
                  >
                    <Typography variant="subtitle1" sx={{ fontWeight: 800, color: "#f1f5f9", mb: 0.5 }}>
                      Backend & Network
                    </Typography>
                    <Typography variant="caption" sx={{ color: "#94a3b8", display: "block", mb: 2.5 }}>
                      Configure REST API base URLs for authentication and cloud graph storage.
                    </Typography>

                    <Box sx={{ display: "flex", flexDirection: "column", gap: 2.25 }}>
                      <TextField
                        id="auth-server-address"
                        label="Auth Service URL"
                        placeholder="http://127.0.0.1:8081"
                        variant="outlined"
                        size="small"
                        fullWidth
                        InputLabelProps={{ shrink: true }}
                        onChange={(e) => {
                          dispatch(setAuthEndpoint(e.target.value));
                          services.auth.setEndpoint(e.target.value);
                        }}
                        value={settings.ducks.endpoints.auth}
                        sx={fieldSx}
                      />
                      <TextField
                        id="graph-server-address"
                        label="Graph Service URL"
                        placeholder="http://127.0.0.1:8081"
                        variant="outlined"
                        size="small"
                        fullWidth
                        InputLabelProps={{ shrink: true }}
                        onChange={(e) => {
                          dispatch(setGraphEndpoint(e.target.value));
                          services.graph.setEndpoint(e.target.value);
                        }}
                        value={settings.ducks.endpoints.graph}
                        sx={fieldSx}
                      />
                    </Box>
                  </Paper>
                </Box>
              }
            />
          )}
          <Route
            path="updates"
            element={
              <Box sx={{ display: "flex", flexDirection: "column", gap: 2.25 }}>
                <Paper
                  elevation={0}
                  sx={{
                    p: 2.5,
                    borderRadius: "12px",
                    bgcolor: "#1d3f73",
                    border: "1px solid rgba(147, 197, 253, 0.18)",
                    backgroundImage: "none",
                  }}
                >
                  <Box
                    sx={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 2,
                      mb: 2.25,
                    }}
                  >
                    <Box>
                      <Typography variant="subtitle1" sx={{ fontWeight: 800, color: "#f8fafc", mb: 0.4 }}>
                        Ducks Desktop Updates
                      </Typography>
                      <Typography variant="caption" sx={{ color: "#b6cbe6" }}>
                        Atomic Velopack delta updates on the Windows (win) channel.
                      </Typography>
                    </Box>
                    <Chip
                      label={`v${updateStatus?.currentVersion || "0.1.0"}`}
                      className="font-mono"
                      size="small"
                      sx={{
                        bgcolor: "#071122",
                        color: "#ffd43b",
                        border: "1px solid rgba(255, 212, 59, 0.35)",
                        fontWeight: 700,
                      }}
                    />
                  </Box>

                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                      gap: 1.5,
                      mb: 2.5,
                    }}
                  >
                    <Box
                      sx={{
                        p: 1.5,
                        borderRadius: "10px",
                        bgcolor: "#102544",
                        border: "1px solid rgba(147, 197, 253, 0.18)",
                      }}
                    >
                      <Typography variant="caption" sx={{ color: "#b6cbe6", display: "block", mb: 0.5 }}>
                        UPDATE STATUS
                      </Typography>
                      <Typography variant="body2" sx={{ color: "#f8fafc", fontWeight: 600 }}>
                        {updateStatus?.message || "Ready"}
                      </Typography>
                    </Box>
                    <Box
                      sx={{
                        p: 1.5,
                        borderRadius: "10px",
                        bgcolor: "#102544",
                        border: "1px solid rgba(147, 197, 253, 0.18)",
                      }}
                    >
                      <Typography variant="caption" sx={{ color: "#b6cbe6", display: "block", mb: 0.5 }}>
                        BUNDLED AUDIO ENGINE
                      </Typography>
                      <Typography
                        variant="body2"
                        sx={{
                          color: engineDefaults?.isBundled ? "#4ade80" : "#cbd5e1",
                          fontWeight: 600,
                        }}
                      >
                        {engineDefaults?.isBundled
                          ? "Installed & ready"
                          : engineDefaults?.exe
                          ? "Dev binary detected"
                          : "Manual / external mode"}
                      </Typography>
                    </Box>
                  </Box>

                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.25 }}>
                    <Button
                      variant="contained"
                      data-testid="check-updates-button"
                      onClick={() => {
                        if (onCheckForUpdates) {
                          onCheckForUpdates();
                        } else if (onOpenUpdateDialog) {
                          onOpenUpdateDialog();
                        }
                      }}
                      sx={{
                        bgcolor: "#2979ff",
                        fontWeight: 700,
                        textTransform: "none",
                        borderRadius: "8px",
                        "&:hover": { bgcolor: "#1d4ed8" },
                      }}
                    >
                      Check for Updates Now
                    </Button>
                    {updateStatus?.phase === "ready" && onOpenUpdateDialog && (
                      <Button
                        variant="contained"
                        onClick={onOpenUpdateDialog}
                        sx={{
                          bgcolor: "#00e639",
                          color: "#05080d",
                          fontWeight: 800,
                          textTransform: "none",
                          borderRadius: "8px",
                          "&:hover": { bgcolor: "#16a34a" },
                        }}
                      >
                        Restart &amp; Install v{updateStatus.targetVersion}
                      </Button>
                    )}
                    <Button
                      variant="outlined"
                      data-testid="preview-splash-button"
                      onClick={() => {
                        void window.ducksApi?.updater?.previewSplash?.();
                      }}
                      sx={{
                        textTransform: "none",
                        borderRadius: "8px",
                        borderColor: "rgba(255, 212, 59, 0.35)",
                        color: "#ffd43b",
                        "&:hover": {
                          borderColor: "#ffd43b",
                          bgcolor: alpha("#ffd43b", 0.08),
                        },
                      }}
                    >
                      Preview Update Splash
                    </Button>
                  </Box>

                  <Box
                    sx={{
                      mt: 2.5,
                      pt: 1.75,
                      borderTop: "1px solid rgba(147, 197, 253, 0.14)",
                    }}
                  >
                    <Typography
                      variant="caption"
                      data-testid="asio-trademark-notice"
                      sx={{ color: "#94a3b8", display: "block" }}
                    >
                      ASIO is a registered trademark of Steinberg Media Technologies GmbH.
                    </Typography>
                  </Box>
                </Paper>
              </Box>
            }
          />
          <Route path="*" element={<Navigate replace to="audio" />} />
        </Routes>
      </Box>
    </SettingsShell>
  );
};

export default Settings;
