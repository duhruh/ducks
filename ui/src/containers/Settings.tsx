import CodeRoundedIcon from "@mui/icons-material/CodeRounded";
import DeveloperModeRoundedIcon from "@mui/icons-material/DeveloperModeRounded";
import FileDownloadRoundedIcon from "@mui/icons-material/FileDownloadRounded";
import LoginIcon from "@mui/icons-material/Login";
import LogoutIcon from "@mui/icons-material/Logout";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import SpeakerIcon from "@mui/icons-material/Speaker";
import SystemUpdateAltIcon from "@mui/icons-material/SystemUpdateAlt";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Paper,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import { alpha, styled } from "@mui/material/styles";
import { Fragment, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import AudioSettings from "../components/AudioSettings";
import DeveloperSettings from "../components/DeveloperSettings";
import GeneralSettings from "../components/GeneralSettings";
import { isCloudAccountsEnabled } from "../config/features";
import { logoutUser } from "../reducers/auth";
import {
  setAudioDevice,
  setAudioDevices,
} from "../reducers/ducks";
import {
  clearDucksLogs,
  resetBackendEndpoints,
  resolveAuthEndpoint,
  resolveGraphEndpoint,
  setAudioEndpoint,
  setAuthEndpoint,
  setAutoStartEngine,
  setConfigPath,
  setDeveloperMode,
  setEngineVariant,
  setExePath,
  setGraphEndpoint,
  setLaunchAtStartup,
  setStartMinimized,
} from "../reducers/settings";
import { services } from "../store";
import {
  selectAuth,
  selectDashboard,
  selectDucks,
  selectMidi,
  selectMixer,
  selectPlugins,
  selectSearch,
  selectSettings,
  useAppDispatch,
} from "../store/hooks";
import {
  buildDiagnosticsBundle,
  downloadDiagnosticsBundle,
} from "../utils/diagnostics";
import type {
  EngineDefaults,
  UpdateStatus,
  VirtualDriverInstallerStatus,
} from "../types/ducksApi";
import type {
  SystemDefaultAudioDevices,
  VirtualDriverStatus,
} from "../types/models";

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

const VALID_TABS = new Set([
  "/settings/audio",
  "/settings/general",
  "/settings/updates",
]);

const DEV_VALID_TABS = new Set([
  "/settings/audio",
  "/settings/general",
  "/settings/updates",
  "/settings/developer",
]);

const GITHUB_REPO_URL = "https://github.com/duhruh/ducks";
const GITHUB_RELEASES_API = "https://api.github.com/repos/duhruh/ducks/releases";

interface ReleaseNotesData {
  tagName: string;
  name: string;
  publishedAt?: string;
  htmlUrl: string;
  body: string;
  isFallbackLatest?: boolean;
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <Fragment key={`t-${keyIdx++}`}>
          {text.slice(lastIndex, match.index)}
        </Fragment>
      );
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <Box
          key={`b-${keyIdx++}`}
          component="strong"
          sx={{ color: "#f8fafc", fontWeight: 700 }}
        >
          {token.slice(2, -2)}
        </Box>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <Box
          key={`c-${keyIdx++}`}
          component="code"
          sx={{
            px: 0.55,
            py: 0.1,
            borderRadius: "4px",
            bgcolor: "rgba(96, 165, 250, 0.14)",
            border: "1px solid rgba(147, 197, 253, 0.2)",
            color: "#93c5fd",
            fontSize: "0.75rem",
            fontFamily:
              "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
          }}
        >
          {token.slice(1, -1)}
        </Box>
      );
    } else {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(token);
      if (linkMatch) {
        parts.push(
          <Box
            key={`a-${keyIdx++}`}
            component="a"
            href={linkMatch[2]}
            target="_blank"
            rel="noreferrer"
            sx={{
              color: "#60a5fa",
              textDecoration: "underline",
              textUnderlineOffset: "2px",
              "&:hover": { color: "#93c5fd" },
            }}
          >
            {linkMatch[1]}
          </Box>
        );
      } else {
        parts.push(<Fragment key={`r-${keyIdx++}`}>{token}</Fragment>);
      }
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(<Fragment key={`e-${keyIdx++}`}>{text.slice(lastIndex)}</Fragment>);
  }
  return parts;
}

function renderReleaseNotesMarkdown(markdown: string): ReactNode[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const nodes: ReactNode[] = [];

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      nodes.push(<Box key={`sp-${idx}`} sx={{ height: 6 }} />);
      return;
    }

    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      nodes.push(
        <Typography
          key={`h-${idx}`}
          variant="body2"
          sx={{
            mt: idx === 0 ? 0 : level <= 2 ? 1.25 : 0.9,
            mb: 0.45,
            fontSize: level === 1 ? "0.9rem" : level === 2 ? "0.84rem" : "0.78rem",
            fontWeight: 800,
            letterSpacing: level >= 3 ? "0.02em" : "0.01em",
            color: level <= 2 ? "#f8fafc" : "#ffd43b",
          }}
        >
          {renderInlineMarkdown(content)}
        </Typography>
      );
      return;
    }

    const bulletMatch = /^(\s*)[-*]\s+(.+)$/.exec(rawLine);
    if (bulletMatch) {
      const indentLevel = Math.min(2, Math.floor(bulletMatch[1].length / 2));
      nodes.push(
        <Box
          key={`li-${idx}`}
          sx={{
            display: "flex",
            alignItems: "flex-start",
            gap: 0.85,
            pl: indentLevel * 1.5,
            mb: 0.4,
          }}
        >
          <Box
            component="span"
            sx={{
              mt: "7px",
              width: 4,
              height: 4,
              borderRadius: "50%",
              bgcolor: "#60a5fa",
              flexShrink: 0,
            }}
          />
          <Typography
            variant="body2"
            sx={{
              fontSize: "0.79rem",
              lineHeight: 1.55,
              color: "#cbd5e1",
              wordBreak: "break-word",
            }}
          >
            {renderInlineMarkdown(bulletMatch[2])}
          </Typography>
        </Box>
      );
      return;
    }

    nodes.push(
      <Typography
        key={`p-${idx}`}
        variant="body2"
        sx={{
          fontSize: "0.79rem",
          lineHeight: 1.55,
          color: "#cbd5e1",
          mb: 0.45,
          wordBreak: "break-word",
        }}
      >
        {renderInlineMarkdown(trimmed)}
      </Typography>
    );
  });

  return nodes;
}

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
  const auth = useSelector(selectAuth, shallowEqual);
  const dashboard = useSelector(selectDashboard, shallowEqual);
  const settings = useSelector(selectSettings, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);
  const midi = useSelector(selectMidi, shallowEqual);
  const mixer = useSelector(selectMixer, shallowEqual);
  const plugins = useSelector(selectPlugins, shallowEqual);
  const search = useSelector(selectSearch, shallowEqual);
  const dispatch = useAppDispatch();
  const [diagnosticsNotice, setDiagnosticsNotice] = useState<string | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const [engineDefaults] = useState<EngineDefaults | null>(
    () => window.ducksApi?.process?.getDefaults?.() ?? null
  );
  const [isLoadingDevices, setIsLoadingDevices] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [virtualStatus, setVirtualStatus] = useState<VirtualDriverStatus | null>(
    null
  );
  const [installerStatus, setInstallerStatus] =
    useState<VirtualDriverInstallerStatus | null>(null);
  const [systemDefaults, setSystemDefaults] =
    useState<SystemDefaultAudioDevices | null>(null);
  const [releaseNotes, setReleaseNotes] = useState<ReleaseNotesData | null>(null);
  const [releaseNotesStatus, setReleaseNotesStatus] = useState<
    "idle" | "loading" | "loaded" | "error"
  >("idle");
  const releaseNotesCacheRef = useRef<Record<string, ReleaseNotesData>>({});
  const releaseNotesAbortRef = useRef<AbortController | null>(null);
  const cloudAccountsEnabled = isCloudAccountsEnabled();
  const developerMode = Boolean(settings.ducks.developerMode);
  const appVersion = (updateStatus?.currentVersion || "0.1.0").replace(/^v/i, "");

  const validTabs = developerMode ? DEV_VALID_TABS : VALID_TABS;
  const tabValue = validTabs.has(location.pathname)
    ? location.pathname
    : "/settings/audio";

  const fetchReleaseNotes = useCallback(
    async (forceRefresh = false) => {
      if (!forceRefresh) {
        const cached = releaseNotesCacheRef.current[appVersion];
        if (cached) {
          setReleaseNotes(cached);
          setReleaseNotesStatus("loaded");
          return;
        }
      }

      releaseNotesAbortRef.current?.abort();
      const controller = new AbortController();
      releaseNotesAbortRef.current = controller;

      setReleaseNotesStatus("loading");
      try {
        const headers = { Accept: "application/vnd.github+json" };
        let isFallbackLatest = false;
        let res = await fetch(
          `${GITHUB_RELEASES_API}/tags/v${encodeURIComponent(appVersion)}`,
          { headers, signal: controller.signal }
        );
        if (res.status === 404) {
          isFallbackLatest = true;
          res = await fetch(`${GITHUB_RELEASES_API}/latest`, {
            headers,
            signal: controller.signal,
          });
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = (await res.json()) as {
          tag_name?: string;
          name?: string;
          published_at?: string;
          html_url?: string;
          body?: string;
        };
        if (controller.signal.aborted) return;
        const parsed: ReleaseNotesData = {
          tagName: json.tag_name || `v${appVersion}`,
          name: json.name || json.tag_name || `v${appVersion}`,
          publishedAt: json.published_at,
          htmlUrl:
            json.html_url || `${GITHUB_REPO_URL}/releases/tag/v${appVersion}`,
          body: (json.body || "").trim(),
          isFallbackLatest,
        };
        releaseNotesCacheRef.current[appVersion] = parsed;
        setReleaseNotes(parsed);
        setReleaseNotesStatus("loaded");
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setReleaseNotesStatus("error");
      }
    },
    [appVersion]
  );

  useEffect(() => {
    if (tabValue !== "/settings/updates") {
      return;
    }
    void fetchReleaseNotes(false);
    return () => {
      releaseNotesAbortRef.current?.abort();
    };
  }, [tabValue, fetchReleaseNotes]);

  const onTabChange = (_event: React.SyntheticEvent, newValue: string) => {
    navigate(newValue);
  };

  const onAuthAction = () => {
    if (!auth.isOffline) {
      dispatch(logoutUser());
    }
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
      try {
        const vStatus = await services.audio.GetVirtualDriverStatus();
        setVirtualStatus(vStatus);
      } catch {
        // Optional virtual driver check.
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
          // Optional installer check.
        }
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
            icon={<TuneRoundedIcon sx={{ fontSize: 18 }} />}
            iconPosition="start"
            label="General"
            data-testid="general-settings"
            value="/settings/general"
          />
          <Tab
            icon={<SystemUpdateAltIcon sx={{ fontSize: 18 }} />}
            iconPosition="start"
            label="Updates & About"
            data-testid="updates-settings"
            value="/settings/updates"
          />
          {developerMode && (
            <Tab
              icon={<DeveloperModeRoundedIcon sx={{ fontSize: 18, color: "#ffd43b" }} />}
              iconPosition="start"
              label={
                <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}>
                  <span>Developer</span>
                  <Chip
                    size="small"
                    label="DEV"
                    sx={{
                      height: 16,
                      fontSize: "0.58rem",
                      fontWeight: 800,
                      bgcolor: alpha("#ffd43b", 0.14),
                      color: "#ffd43b",
                      border: "1px solid rgba(255, 212, 59, 0.35)",
                      "& .MuiChip-label": { px: 0.6 },
                    }}
                  />
                </Box>
              }
              data-testid="developer-settings"
              value="/settings/developer"
            />
          )}
        </StudioTabs>

        {cloudAccountsEnabled && (
          <Button
            onClick={onAuthAction}
            data-testid="logout-settings"
            startIcon={auth.isOffline ? <LoginIcon /> : <LogoutIcon />}
            fullWidth
            sx={{
              justifyContent: "flex-start",
              pl: 1.75,
              py: 1,
              mt: 1,
              borderRadius: "8px",
              textTransform: "none",
              fontWeight: 600,
              color: auth.isOffline ? "#93c5fd" : "#fb7185",
              bgcolor: alpha(auth.isOffline ? "#2979ff" : "#f43f5e", 0.08),
              border: `1px solid ${alpha(auth.isOffline ? "#60a5fa" : "#f43f5e", 0.22)}`,
              "&:hover": {
                bgcolor: alpha(auth.isOffline ? "#2979ff" : "#f43f5e", 0.16),
                borderColor: alpha(auth.isOffline ? "#60a5fa" : "#f43f5e", 0.4),
              },
            }}
          >
            {auth.isOffline ? "Sign In" : "Logout"}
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
                mixerState={{
                  enabled: mixer.enabled,
                  strips: mixer.strips,
                  buses: mixer.buses,
                }}
                virtualStatus={virtualStatus}
                installerStatus={installerStatus}
                systemDefaults={systemDefaults}
                onSystemDefaultsChange={setSystemDefaults}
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
            path="general"
            element={
              <GeneralSettings
                settings={settings}
                ducks={ducks}
                onClearDucksLogs={() => dispatch(clearDucksLogs())}
                onStart={services.processRunner.start}
                onStop={services.processRunner.stop}
                onRestart={services.processRunner.restart}
                updateProcessConfig={services.processRunner.setExecConfig}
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
              />
            }
          />
          <Route
            path="developer"
            element={
              developerMode ? (
                <DeveloperSettings
                  settings={settings}
                  ducks={ducks}
                  cloudAccountsEnabled={cloudAccountsEnabled}
                  onTurnOffDeveloperMode={() => {
                    dispatch(setDeveloperMode(false));
                    navigate("/settings/general", { replace: true });
                  }}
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
                  onSetAudioEndpoint={(ep) => dispatch(setAudioEndpoint(ep))}
                  onSetAuthEndpoint={(ep) => {
                    dispatch(setAuthEndpoint(ep));
                    services.auth.setEndpoint(resolveAuthEndpoint(ep));
                  }}
                  onSetGraphEndpoint={(ep) => {
                    dispatch(setGraphEndpoint(ep));
                    services.graph.setEndpoint(resolveGraphEndpoint(ep));
                  }}
                  onResetBackendEndpoints={() => {
                    dispatch(resetBackendEndpoints());
                    services.auth.setEndpoint(resolveAuthEndpoint(""));
                    services.graph.setEndpoint(resolveGraphEndpoint(""));
                  }}
                />
              ) : (
                <Navigate replace to="/settings/general" />
              )
            }
          />
          <Route path="ducks" element={<Navigate replace to="/settings/general" />} />
          <Route
            path="network"
            element={
              <Navigate
                replace
                to={developerMode ? "/settings/developer" : "/settings/general"}
              />
            }
          />
          <Route
            path="updates"
            element={
              <Box
                sx={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 2.25,
                  height: "100%",
                  overflowY: "auto",
                  pr: 0.5,
                  pb: 4,
                }}
              >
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
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                      <Chip
                        label={`v${appVersion}`}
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
                  </Box>

                  {/* Void-style Release Notes Panel */}
                  <Box
                    data-testid="release-notes-panel"
                    sx={{
                      mt: 2.5,
                      borderRadius: "10px",
                      bgcolor: "#0a182e",
                      border: "1px solid rgba(147, 197, 253, 0.16)",
                      overflow: "hidden",
                    }}
                  >
                    <Box
                      sx={{
                        px: 1.75,
                        py: 1.15,
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 1,
                        bgcolor: "#0d203c",
                        borderBottom: "1px solid rgba(147, 197, 253, 0.14)",
                      }}
                    >
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <Typography
                          variant="subtitle2"
                          sx={{ fontWeight: 800, color: "#f8fafc", fontSize: "0.84rem" }}
                        >
                          Release Notes
                        </Typography>
                        <Chip
                          size="small"
                          label={`v${appVersion}`}
                          className="font-mono"
                          sx={{
                            height: 20,
                            fontSize: "0.68rem",
                            fontWeight: 700,
                            bgcolor: "#071122",
                            color: "#ffd43b",
                            border: "1px solid rgba(255, 212, 59, 0.3)",
                          }}
                        />
                        {releaseNotes?.isFallbackLatest &&
                          releaseNotes.tagName &&
                          releaseNotes.tagName !== `v${appVersion}` && (
                            <Chip
                              size="small"
                              label={`Latest: ${releaseNotes.tagName}`}
                              className="font-mono"
                              sx={{
                                height: 20,
                                fontSize: "0.64rem",
                                fontWeight: 700,
                                bgcolor: "rgba(96, 165, 250, 0.14)",
                                color: "#93c5fd",
                                border: "1px solid rgba(96, 165, 250, 0.28)",
                              }}
                            />
                          )}
                      </Box>

                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                        <Button
                          component="a"
                          href={
                            releaseNotes?.htmlUrl ||
                            `${GITHUB_REPO_URL}/releases/tag/v${appVersion}`
                          }
                          target="_blank"
                          rel="noreferrer"
                          size="small"
                          variant="outlined"
                          data-testid="release-notes-github-link"
                          endIcon={<OpenInNewRoundedIcon sx={{ fontSize: "13px !important" }} />}
                          sx={{
                            height: 24,
                            px: 1,
                            fontSize: "0.7rem",
                            fontWeight: 700,
                            textTransform: "none",
                            borderRadius: "6px",
                            borderColor: "rgba(147, 197, 253, 0.25)",
                            color: "#dbeafe",
                            "&:hover": {
                              borderColor: "#60a5fa",
                              bgcolor: "rgba(59, 130, 246, 0.12)",
                            },
                          }}
                        >
                          GitHub Release
                        </Button>
                        <Button
                          component="a"
                          href={GITHUB_REPO_URL}
                          target="_blank"
                          rel="noreferrer"
                          size="small"
                          variant="outlined"
                          data-testid="release-notes-source-link"
                          startIcon={<CodeRoundedIcon sx={{ fontSize: "14px !important" }} />}
                          endIcon={<OpenInNewRoundedIcon sx={{ fontSize: "13px !important" }} />}
                          sx={{
                            height: 24,
                            px: 1,
                            fontSize: "0.7rem",
                            fontWeight: 700,
                            textTransform: "none",
                            borderRadius: "6px",
                            borderColor: "rgba(147, 197, 253, 0.25)",
                            color: "#dbeafe",
                            "&:hover": {
                              borderColor: "#60a5fa",
                              bgcolor: "rgba(59, 130, 246, 0.12)",
                            },
                          }}
                        >
                          Source Code
                        </Button>
                      </Box>
                    </Box>

                    <Box
                      data-testid="release-notes-body"
                      sx={{
                        px: 1.75,
                        py: 1.5,
                        maxHeight: 260,
                        overflowY: "auto",
                        "&::-webkit-scrollbar": { width: 6 },
                        "&::-webkit-scrollbar-track": { bgcolor: "transparent" },
                        "&::-webkit-scrollbar-thumb": {
                          bgcolor: "rgba(148, 163, 184, 0.25)",
                          borderRadius: 3,
                        },
                      }}
                    >
                      {releaseNotesStatus === "loading" ? (
                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 1.25,
                            py: 2,
                            color: "#94a3b8",
                          }}
                        >
                          <CircularProgress size={16} sx={{ color: "#60a5fa" }} />
                          <Typography variant="caption" sx={{ color: "#94a3b8" }}>
                            Loading release notes for v{appVersion}...
                          </Typography>
                        </Box>
                      ) : releaseNotesStatus === "error" ? (
                        <Box
                          sx={{
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 1,
                            py: 1,
                          }}
                        >
                          <Typography variant="caption" sx={{ color: "#94a3b8" }}>
                            Unable to load release notes while offline or rate-limited. View the changelog directly on GitHub.
                          </Typography>
                          <Button
                            size="small"
                            variant="text"
                            onClick={() => {
                              delete releaseNotesCacheRef.current[appVersion];
                              void fetchReleaseNotes(true);
                            }}
                            sx={{
                              textTransform: "none",
                              fontSize: "0.72rem",
                              fontWeight: 700,
                              color: "#60a5fa",
                              minWidth: 0,
                              px: 1,
                            }}
                          >
                            Retry
                          </Button>
                        </Box>
                      ) : releaseNotes?.body ? (
                        <Box>{renderReleaseNotesMarkdown(releaseNotes.body)}</Box>
                      ) : (
                        <Typography variant="caption" sx={{ color: "#94a3b8" }}>
                          No changelog details were published for v{appVersion}.
                        </Typography>
                      )}
                    </Box>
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

                <Paper
                  elevation={0}
                  data-testid="diagnostics-card"
                  sx={{
                    p: 2.5,
                    borderRadius: "12px",
                    bgcolor: "#1d3f73",
                    border: "1px solid rgba(147, 197, 253, 0.18)",
                    backgroundImage: "none",
                    display: "flex",
                    flexDirection: "column",
                    gap: 1.5,
                  }}
                >
                  <Box
                    sx={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 1.5,
                    }}
                  >
                    <Box>
                      <Typography variant="subtitle1" sx={{ fontWeight: 800, color: "#f8fafc", mb: 0.3 }}>
                        Troubleshooting &amp; Diagnostics
                      </Typography>
                      <Typography variant="caption" sx={{ color: "#b6cbe6" }}>
                        Export a sanitized JSON snapshot of device status, mixer counts, MIDI bindings, plugins, and recent engine logs (no tokens, emails, or local paths).
                      </Typography>
                    </Box>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<FileDownloadRoundedIcon />}
                      data-testid="export-diagnostics-button"
                      onClick={() => {
                        const bundle = buildDiagnosticsBundle({
                          appVersion,
                          isEngineRunning: ducks.isRunning,
                          audioDevices: ducks.audioDevices,
                          currentAudioDevice: ducks.currentAudioDevice,
                          mixerEnabled: mixer.enabled,
                          strips: mixer.strips,
                          buses: mixer.buses,
                          midiMappingCount: Object.keys(midi.mappings ?? {}).length,
                          hotkeyCount: Object.keys(midi.hotkeys ?? {}).length,
                          pluginNames: plugins.plugins.map((p) => p.name),
                          cloudAccountsEnabled,
                          isCloudSignedIn:
                            auth.isLoggedIn && !auth.isOffline && !auth.isDemo,
                          cloudChainCount: dashboard.cloudGraphs.length,
                          favoriteCount: search.favoriteUuids.length,
                          logs: settings.ducks.logs,
                        });
                        const fileName = downloadDiagnosticsBundle(bundle);
                        setDiagnosticsNotice(`Exported ${fileName}.`);
                      }}
                    >
                      Export Diagnostics (.json)
                    </Button>
                  </Box>
                  {diagnosticsNotice && (
                    <Alert
                      severity="success"
                      onClose={() => setDiagnosticsNotice(null)}
                    >
                      {diagnosticsNotice}
                    </Alert>
                  )}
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
