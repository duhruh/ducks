import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import ReplayIcon from "@mui/icons-material/Replay";
import SaveIcon from "@mui/icons-material/Save";
import SearchIcon from "@mui/icons-material/Search";
import StopIcon from "@mui/icons-material/Stop";
import VerticalAlignBottomIcon from "@mui/icons-material/VerticalAlignBottom";
import {
  Box,
  Button,
  Chip,
  IconButton,
  InputAdornment,
  Paper,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useEffect, useMemo, useRef, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { useMidiLearn } from "../contexts/MidiContext";
import type { DucksState } from "../reducers/ducks";
import type { SettingsState } from "../reducers/settings";
import { selectMidi } from "../store/hooks";
import type { EngineDefaults, EngineVariant } from "../types/ducksApi";

export interface DuckSettingsProps {
  settings: SettingsState;
  ducks: DucksState;
  onClearDucksLogs: () => void;
  onStart: () => void;
  onStop: () => void;
  onRestart: () => void;
  updateProcessConfig: (exe: string, configPath: string) => void;
  initializeClient: (endpoint: string) => void;
  onSetExe: (exe: string) => void;
  onSetConfigPath: (configPath: string) => void;
  onSelectEngineVariant?: (variant: EngineVariant) => void;
  onSetAutoStartEngine?: (enabled: boolean) => void;
  onSetLaunchAtStartup?: (enabled: boolean) => void;
  onSetStartMinimized?: (enabled: boolean) => void;
  onSetAudioEndpoint: (endpoint: string) => void;
  onSetAuthEndpoint?: (endpoint: string) => void;
  onSetGraphEndpoint?: (endpoint: string) => void;
}

const getLogLineColor = (line: string): string => {
  const lower = line.toLowerCase();
  if (
    lower.includes("error") ||
    lower.includes("[err") ||
    lower.includes("panic") ||
    lower.includes("fatal")
  ) {
    return "#fb7185";
  }
  if (lower.includes("warn")) {
    return "#ffd43b";
  }
  if (lower.includes("server listening")) {
    return "#4ade80";
  }
  if (lower.includes("info")) {
    return "#60a5fa";
  }
  if (lower.includes("debug") || lower.includes("trace")) {
    return "#64748b";
  }
  return "#cbd5e1";
};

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

const DuckSettings = ({
  settings,
  ducks,
  onClearDucksLogs,
  onStart,
  onStop,
  onRestart,
  updateProcessConfig,
  initializeClient,
  onSetExe,
  onSetConfigPath,
  onSelectEngineVariant,
  onSetAutoStartEngine,
  onSetLaunchAtStartup,
  onSetStartMinimized,
  onSetAudioEndpoint,
}: DuckSettingsProps) => {
  const midi = useSelector(selectMidi, shallowEqual);
  const { openMidiMapMode } = useMidiLearn();
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [copiedFeedback, setCopiedFeedback] = useState(false);
  const [logFilter, setLogFilter] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const [defaults] = useState<EngineDefaults | null>(
    () => window.ducksApi?.process?.getDefaults?.() ?? null
  );
  const consoleRef = useRef<HTMLDivElement | null>(null);

  const handleUseBundledDefaults = () => {
    const defaultVariant = defaults?.engines?.activeDefault ?? "native";
    const defaultExe = defaults?.engines?.[defaultVariant] ?? defaults?.exe ?? "";
    const defaultConfig = defaults?.configPath ?? "";
    onSelectEngineVariant?.(defaultVariant);
    onSetExe(defaultExe);
    onSetConfigPath(defaultConfig);
    updateProcessConfig(defaultExe, defaultConfig);
    if (ducks.isStarted) {
      onRestart();
    }
  };

  const activeEngineVariant: EngineVariant =
    settings.ducks.exe &&
    defaults?.engines?.native &&
    settings.ducks.exe === defaults.engines.native
      ? "native"
      : settings.ducks.exe &&
        defaults?.engines?.juce &&
        settings.ducks.exe === defaults.engines.juce
      ? "juce"
      : settings.ducks.engineVariant ?? defaults?.engines?.activeDefault ?? "native";

  const handleSelectEngineVariant = (variant: EngineVariant) => {
    const targetExe = defaults?.engines?.[variant];
    if (!targetExe) {
      return;
    }
    onSelectEngineVariant?.(variant);
    onSetExe(targetExe);
    updateProcessConfig(targetExe, settings.ducks.configPath);
    if (ducks.isStarted) {
      onRestart();
    }
  };

  const handleStart = () => {
    updateProcessConfig(settings.ducks.exe, settings.ducks.configPath);
    onStart();
  };

  const handleSave = () => {
    updateProcessConfig(settings.ducks.exe, settings.ducks.configPath);
    if (ducks.isRunning) {
      initializeClient(settings.ducks.endpoints.audio);
    }
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 2000);
  };

  const filteredLogs = useMemo(() => {
    const query = logFilter.trim().toLowerCase();
    if (!query) {
      return settings.ducks.logs;
    }
    return settings.ducks.logs.filter((line) => line.toLowerCase().includes(query));
  }, [settings.ducks.logs, logFilter]);

  useEffect(() => {
    if (autoScroll && consoleRef.current) {
      consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    }
  }, [filteredLogs.length, autoScroll]);

  const handleCopyLogs = () => {
    const content = filteredLogs.join("\n");
    if (!navigator.clipboard?.writeText) {
      return;
    }
    void navigator.clipboard.writeText(content).then(() => {
      setCopiedFeedback(true);
      window.setTimeout(() => setCopiedFeedback(false), 1800);
    });
  };

  const statusLabel = ducks.isRunning
    ? "ENGINE RUNNING"
    : ducks.isStarted
    ? "STARTING..."
    : "STOPPED";
  const statusColor = ducks.isRunning
    ? "#22c55e"
    : ducks.isStarted
    ? "#ffd43b"
    : "#64748b";

  const hotkeyCount = Object.keys(midi?.hotkeys ?? {}).length;
  const midiBindingCount = Object.keys(midi?.mappings ?? {}).length;

  return (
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
      {/* Status Hero Card */}
      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          borderRadius: "12px",
          background: "linear-gradient(135deg, #1d3f73 0%, #16325b 100%)",
          border: `1px solid ${
            ducks.isRunning ? alpha("#22c55e", 0.4) : "rgba(147, 197, 253, 0.18)"
          }`,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 2,
          backgroundImage: "none",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
          <Box
            sx={{
              width: 14,
              height: 14,
              borderRadius: "50%",
              bgcolor: statusColor,
              boxShadow: ducks.isRunning || ducks.isStarted ? `0 0 14px ${statusColor}` : "none",
              flexShrink: 0,
            }}
          />
          <Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Typography
                variant="subtitle1"
                sx={{ fontWeight: 800, letterSpacing: "0.06em", color: "#f1f5f9" }}
              >
                {statusLabel}
              </Typography>
              <Chip
                size="small"
                label={settings.ducks.endpoints.audio}
                sx={{
                  height: 20,
                  fontSize: "0.68rem",
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                  color: "#60a5fa",
                  bgcolor: "#102544",
                  border: "1px solid rgba(96, 165, 250, 0.28)",
                }}
              />
            </Box>
            <Typography variant="caption" sx={{ color: "#94a3b8" }}>
              Ducks native audio engine process & gRPC bridge
            </Typography>
          </Box>
        </Box>

        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Button
            variant="contained"
            startIcon={<PlayArrowIcon />}
            onClick={handleStart}
            disabled={ducks.isStarted}
            data-testid="start-ducks-button"
            sx={{
              bgcolor: "#22c55e",
              color: "#071122",
              fontWeight: 700,
              textTransform: "none",
              borderRadius: "8px",
              "&:hover": { bgcolor: "#16a34a" },
              "&.Mui-disabled": {
                bgcolor: "rgba(34, 197, 94, 0.14)",
                color: "rgba(148, 163, 184, 0.45)",
              },
            }}
          >
            Start
          </Button>
          <Button
            variant="contained"
            startIcon={<StopIcon />}
            onClick={onStop}
            disabled={!ducks.isStarted}
            data-testid="stop-ducks-button"
            sx={{
              bgcolor: "#f43f5e",
              color: "#fff",
              fontWeight: 700,
              textTransform: "none",
              borderRadius: "8px",
              "&:hover": { bgcolor: "#e11d48" },
              "&.Mui-disabled": {
                bgcolor: "rgba(244, 63, 94, 0.12)",
                color: "rgba(148, 163, 184, 0.45)",
              },
            }}
          >
            Stop
          </Button>
          <Button
            variant="outlined"
            startIcon={<ReplayIcon />}
            onClick={onRestart}
            disabled={!ducks.isStarted}
            data-testid="restart-ducks-button"
            sx={{
              borderColor: alpha("#ffd43b", 0.4),
              color: "#ffd43b",
              fontWeight: 700,
              textTransform: "none",
              borderRadius: "8px",
              "&:hover": {
                borderColor: "#ffd43b",
                bgcolor: alpha("#ffd43b", 0.1),
              },
              "&.Mui-disabled": {
                borderColor: "rgba(148, 163, 184, 0.14)",
                color: "rgba(148, 163, 184, 0.35)",
              },
            }}
          >
            Restart
          </Button>
        </Box>
      </Paper>

      {/* Engine Configuration Card */}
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
            alignItems: "center",
            justifyContent: "space-between",
            mb: 2,
          }}
        >
          <Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, color: "#f1f5f9" }}>
                Engine Configuration
              </Typography>
              {defaults?.isBundled && (
                <Chip
                  size="small"
                  label="Bundled Engine Ready"
                  sx={{
                    height: 20,
                    fontSize: "0.66rem",
                    fontWeight: 700,
                    color: "#4ade80",
                    bgcolor: alpha("#22c55e", 0.12),
                    border: `1px solid ${alpha("#22c55e", 0.3)}`,
                  }}
                />
              )}
            </Box>
            <Typography variant="caption" sx={{ color: "#94a3b8" }}>
              Leave paths blank to automatically use the bundled Ducks engine &amp; default config.
            </Typography>
          </Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            {(settings.ducks.exe || settings.ducks.configPath) && defaults?.isBundled && (
              <Button
                size="small"
                variant="outlined"
                onClick={handleUseBundledDefaults}
                sx={{
                  textTransform: "none",
                  borderRadius: "8px",
                  borderColor: "rgba(148, 163, 184, 0.25)",
                  color: "#cbd5e1",
                }}
              >
                Use Bundled Default
              </Button>
            )}
            {savedFeedback && (
              <Chip
                label="Saved"
                size="small"
                sx={{
                  bgcolor: alpha("#22c55e", 0.14),
                  color: "#4ade80",
                  border: `1px solid ${alpha("#22c55e", 0.35)}`,
                  fontWeight: 700,
                }}
              />
            )}
            <Button
              variant="contained"
              startIcon={<SaveIcon />}
              onClick={handleSave}
              data-testid="save-ducks-config-button"
              sx={{
                bgcolor: "#2979ff",
                color: "#f8fafc",
                fontWeight: 700,
                textTransform: "none",
                borderRadius: "8px",
                "&:hover": { bgcolor: "#1d4ed8" },
              }}
            >
              Save
            </Button>
          </Box>
        </Box>

        {Boolean(settings.ducks.developerMode) &&
          defaults?.engines?.juce &&
          defaults?.engines?.native && (
          <Box
            data-testid="engine-variant-switcher"
            sx={{
              mb: 2.5,
              px: 1.5,
              py: 1.25,
              borderRadius: "8px",
              bgcolor: "#102544",
              border: "1px solid rgba(147, 197, 253, 0.16)",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1.5,
            }}
          >
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 700, color: "#f1f5f9" }}>
                Engine Backend
              </Typography>
              <Typography variant="caption" sx={{ color: "#94a3b8" }}>
                Choose which audio engine Ducks runs. Switching restarts the audio engine automatically.
              </Typography>
            </Box>
            <Box
              role="group"
              aria-label="Engine Backend"
              sx={{
                display: "inline-flex",
                p: 0.4,
                borderRadius: "8px",
                bgcolor: "#071122",
                border: "1px solid rgba(147, 197, 253, 0.18)",
                gap: 0.5,
              }}
            >
              <Button
                size="small"
                data-testid="engine-variant-native"
                aria-pressed={activeEngineVariant === "native"}
                onClick={() => handleSelectEngineVariant("native")}
                sx={{
                  px: 1.5,
                  py: 0.5,
                  borderRadius: "6px",
                  textTransform: "none",
                  fontWeight: 700,
                  fontSize: "0.78rem",
                  bgcolor:
                    activeEngineVariant === "native" ? "#ffd43b" : "transparent",
                  color: activeEngineVariant === "native" ? "#071122" : "#94a3b8",
                  "&:hover": {
                    bgcolor:
                      activeEngineVariant === "native"
                        ? "#f59e0b"
                        : "rgba(148, 163, 184, 0.1)",
                    color:
                      activeEngineVariant === "native" ? "#071122" : "#f8fafc",
                  },
                }}
              >
                Native Ducks Engine
              </Button>
              <Button
                size="small"
                data-testid="engine-variant-juce"
                aria-pressed={activeEngineVariant === "juce"}
                onClick={() => handleSelectEngineVariant("juce")}
                sx={{
                  px: 1.5,
                  py: 0.5,
                  borderRadius: "6px",
                  textTransform: "none",
                  fontWeight: 700,
                  fontSize: "0.78rem",
                  bgcolor:
                    activeEngineVariant === "juce" ? "#2979ff" : "transparent",
                  color: activeEngineVariant === "juce" ? "#f8fafc" : "#94a3b8",
                  "&:hover": {
                    bgcolor:
                      activeEngineVariant === "juce"
                        ? "#1d4ed8"
                        : "rgba(148, 163, 184, 0.1)",
                    color: "#f8fafc",
                  },
                }}
              >
                Legacy Engine
              </Button>
            </Box>
          </Box>
        )}

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
            columnGap: 2,
            rowGap: 2.75,
          }}
        >
          <TextField
            id="ducks-exe-path"
            label="Executable Path"
            placeholder={defaults?.exe || "Bundled ducks-engine.exe (auto)"}
            data-testid="ducks-exe-path"
            variant="outlined"
            size="small"
            fullWidth
            InputLabelProps={{ shrink: true }}
            onChange={(e) => onSetExe(e.target.value)}
            value={settings.ducks.exe}
            sx={fieldSx}
          />
          <TextField
            id="ducks-exe-config-path"
            label="Config TOML Path"
            placeholder={defaults?.configPath || "User ducks.toml (auto)"}
            data-testid="ducks-exe-config-path"
            variant="outlined"
            size="small"
            fullWidth
            InputLabelProps={{ shrink: true }}
            onChange={(e) => onSetConfigPath(e.target.value)}
            value={settings.ducks.configPath}
            sx={fieldSx}
          />
          <Box sx={{ gridColumn: { xs: "1", md: "1 / -1" } }}>
            <TextField
              id="ducks-server-address"
              label="Audio gRPC Endpoint"
              placeholder="127.0.0.1:50051"
              data-testid="ducks-server-address"
              variant="outlined"
              size="small"
              fullWidth
              InputLabelProps={{ shrink: true }}
              onChange={(e) => onSetAudioEndpoint(e.target.value)}
              value={settings.ducks.endpoints.audio}
              sx={fieldSx}
            />
          </Box>
          {onSetAutoStartEngine && (
            <Box
              sx={{
                gridColumn: { xs: "1", md: "1 / -1" },
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                px: 1.5,
                py: 1,
                borderRadius: "8px",
                bgcolor: "#102544",
                border: "1px solid rgba(147, 197, 253, 0.16)",
              }}
            >
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 700, color: "#f1f5f9" }}>
                  Auto-start engine on launch
                </Typography>
                <Typography variant="caption" sx={{ color: "#94a3b8" }}>
                  Automatically starts the audio engine and restores your device &amp; active graph when Ducks opens.
                </Typography>
              </Box>
              <Switch
                checked={Boolean(settings.ducks.autoStartEngine)}
                inputProps={{ "aria-label": "Auto-start engine on launch" }}
                onChange={(_e, next) => onSetAutoStartEngine(next)}
                sx={{
                  "& .MuiSwitch-switchBase.Mui-checked": {
                    color: "#ffd43b",
                  },
                  "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                    backgroundColor: "#f59e0b",
                  },
                }}
              />
            </Box>
          )}
        </Box>
      </Paper>

      {/* System Startup Card */}
      <Paper
        elevation={0}
        data-testid="system-startup-card"
        sx={{
          p: 2.5,
          borderRadius: "12px",
          bgcolor: "#1d3f73",
          border: "1px solid rgba(147, 197, 253, 0.18)",
          display: "flex",
          flexDirection: "column",
          gap: 1.5,
          backgroundImage: "none",
        }}
      >
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, color: "#f1f5f9" }}>
            System Startup
          </Typography>
          <Typography variant="caption" sx={{ color: "#94a3b8" }}>
            Control how Ducks launches with your desktop environment.
          </Typography>
        </Box>

        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            px: 1.5,
            py: 1,
            borderRadius: "8px",
            bgcolor: "#102544",
            border: "1px solid rgba(147, 197, 253, 0.16)",
          }}
        >
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 700, color: "#f1f5f9" }}>
              Launch Ducks when Windows starts
            </Typography>
            <Typography variant="caption" sx={{ color: "#94a3b8" }}>
              Automatically register Ducks as a Windows login item.
            </Typography>
          </Box>
          <Switch
            checked={Boolean(settings.ducks.launchAtStartup)}
            inputProps={{ "aria-label": "Launch Ducks when Windows starts" }}
            onChange={(_e, next) => onSetLaunchAtStartup?.(next)}
            sx={{
              "& .MuiSwitch-switchBase.Mui-checked": {
                color: "#ffd43b",
              },
              "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                backgroundColor: "#f59e0b",
              },
            }}
          />
        </Box>

        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            px: 1.5,
            py: 1,
            borderRadius: "8px",
            bgcolor: "#102544",
            border: "1px solid rgba(147, 197, 253, 0.16)",
          }}
        >
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 700, color: "#f1f5f9" }}>
              Start minimized to system tray
            </Typography>
            <Typography variant="caption" sx={{ color: "#94a3b8" }}>
              Keep Ducks running quietly in the tray popover when launched.
            </Typography>
          </Box>
          <Switch
            checked={Boolean(settings.ducks.startMinimized)}
            inputProps={{ "aria-label": "Start minimized to system tray" }}
            onChange={(_e, next) => onSetStartMinimized?.(next)}
            sx={{
              "& .MuiSwitch-switchBase.Mui-checked": {
                color: "#ffd43b",
              },
              "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                backgroundColor: "#f59e0b",
              },
            }}
          />
        </Box>
      </Paper>

      {/* Controls & Hotkeys Shortcut Card */}
      <Paper
        elevation={0}
        data-testid="settings-controls-card"
        sx={{
          p: 2.5,
          borderRadius: "12px",
          bgcolor: "#1d3f73",
          border: "1px solid rgba(147, 197, 253, 0.18)",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1.5,
          backgroundImage: "none",
        }}
      >
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, color: "#f1f5f9" }}>
            Controls &amp; Hotkeys
          </Typography>
          <Typography variant="caption" sx={{ color: "#94a3b8", display: "block" }}>
            Manage keyboard shortcuts and MIDI bindings from the top bar across Home, Mixer, and Patchbay.
          </Typography>
          <Box sx={{ display: "flex", gap: 0.75, mt: 1 }}>
            <Chip
              size="small"
              label={`${hotkeyCount} ${hotkeyCount === 1 ? "hotkey" : "hotkeys"}`}
              sx={{
                height: 22,
                fontSize: "0.68rem",
                fontWeight: 700,
                color: "#ffd43b",
                bgcolor: "rgba(255, 212, 59, 0.12)",
                border: "1px solid rgba(255, 212, 59, 0.3)",
              }}
            />
            <Chip
              size="small"
              label={`${midiBindingCount} MIDI`}
              sx={{
                height: 22,
                fontSize: "0.68rem",
                fontWeight: 700,
                color: "#67e8f9",
                bgcolor: "rgba(6, 182, 212, 0.12)",
                border: "1px solid rgba(34, 211, 238, 0.3)",
              }}
            />
          </Box>
        </Box>
        <Button
          variant="contained"
          data-testid="settings-open-controls"
          onClick={openMidiMapMode}
          sx={{
            textTransform: "none",
            fontWeight: 700,
            borderRadius: "8px",
            bgcolor: "#2979ff",
            color: "#f8fafc",
            "&:hover": { bgcolor: "#1d4ed8" },
          }}
        >
          Open Controls &amp; Hotkeys
        </Button>
      </Paper>

      {/* Live Engine Console */}
      <Paper
        elevation={0}
        sx={{
          borderRadius: "12px",
          bgcolor: "#071122",
          border: "1px solid rgba(147, 197, 253, 0.2)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          flexGrow: 1,
          minHeight: 280,
          backgroundImage: "none",
        }}
      >
        {/* Console toolbar */}
        <Box
          sx={{
            px: 2,
            py: 1.25,
            bgcolor: "#102544",
            borderBottom: "1px solid rgba(147, 197, 253, 0.16)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1.25,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Typography
              variant="caption"
              sx={{
                fontWeight: 800,
                letterSpacing: "0.08em",
                color: "#e2e8f0",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
              }}
            >
              LIVE ENGINE CONSOLE
            </Typography>
            <Chip
              size="small"
              label={`${filteredLogs.length} lines`}
              sx={{
                height: 18,
                fontSize: "0.64rem",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                color: "#b6cbe6",
                bgcolor: "#1d3f73",
              }}
            />
          </Box>

          <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
            <TextField
              size="small"
              placeholder="Filter logs..."
              value={logFilter}
              onChange={(e) => setLogFilter(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon sx={{ fontSize: 15, color: "#64748b" }} />
                  </InputAdornment>
                ),
              }}
              sx={{
                width: 190,
                "& .MuiOutlinedInput-root": {
                  height: 30,
                  bgcolor: "#071122",
                  color: "#f1f5f9",
                  fontSize: "0.75rem",
                  borderRadius: "6px",
                  "& fieldset": { borderColor: "rgba(148, 163, 184, 0.16)" },
                },
              }}
            />

            <Tooltip title={autoScroll ? "Auto-scroll enabled" : "Auto-scroll paused"}>
              <IconButton
                size="small"
                onClick={() => setAutoScroll((prev) => !prev)}
                aria-label="toggle auto-scroll"
                sx={{
                  color: autoScroll ? "#ffd43b" : "#64748b",
                  bgcolor: autoScroll ? alpha("#ffd43b", 0.12) : "transparent",
                  border: `1px solid ${
                    autoScroll ? alpha("#ffd43b", 0.35) : "rgba(148, 163, 184, 0.16)"
                  }`,
                  borderRadius: "6px",
                  p: 0.6,
                }}
              >
                <VerticalAlignBottomIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>

            <Tooltip title={copiedFeedback ? "Copied!" : "Copy logs"}>
              <IconButton
                size="small"
                onClick={handleCopyLogs}
                aria-label="copy logs"
                sx={{
                  color: copiedFeedback ? "#4ade80" : "#94a3b8",
                  border: "1px solid rgba(148, 163, 184, 0.16)",
                  borderRadius: "6px",
                  p: 0.6,
                  "&:hover": { color: "#f8fafc" },
                }}
              >
                <ContentCopyIcon sx={{ fontSize: 15 }} />
              </IconButton>
            </Tooltip>

            <Tooltip title="Clear logs">
              <IconButton
                size="small"
                onClick={onClearDucksLogs}
                data-testid="clear-ducks-log-button"
                aria-label="Clear logs"
                sx={{
                  color: "#94a3b8",
                  border: "1px solid rgba(148, 163, 184, 0.16)",
                  borderRadius: "6px",
                  p: 0.6,
                  "&:hover": {
                    color: "#fb7185",
                    borderColor: alpha("#f43f5e", 0.4),
                    bgcolor: alpha("#f43f5e", 0.12),
                  },
                }}
              >
                <DeleteOutlineIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>
          </Box>
        </Box>

        {/* Console output */}
        <Box
          ref={consoleRef}
          aria-label="Ducks engine logs"
          sx={{
            flexGrow: 1,
            maxHeight: 380,
            overflowY: "auto",
            p: 1.5,
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
            fontSize: "0.76rem",
            lineHeight: 1.6,
            "&::-webkit-scrollbar": { width: 7 },
            "&::-webkit-scrollbar-thumb": {
              background: "rgba(148, 163, 184, 0.2)",
              borderRadius: 4,
            },
          }}
        >
          {filteredLogs.length === 0 ? (
            <Typography
              sx={{
                color: "#475569",
                fontFamily: "inherit",
                fontSize: "inherit",
                py: 3,
                textAlign: "center",
              }}
            >
              {ducks.isStarted
                ? "Waiting for log output..."
                : "Server not running. Click Start to launch the Ducks audio engine."}
            </Typography>
          ) : (
            filteredLogs.map((line, i) => (
              <Box
                key={`${i}-${line.slice(0, 12)}`}
                sx={{
                  display: "flex",
                  gap: 1.5,
                  px: 0.75,
                  py: 0.15,
                  borderRadius: "4px",
                  "&:hover": { bgcolor: "rgba(148, 163, 184, 0.06)" },
                }}
              >
                <Box
                  component="span"
                  sx={{
                    color: "#334155",
                    userSelect: "none",
                    minWidth: 32,
                    textAlign: "right",
                    flexShrink: 0,
                  }}
                >
                  {i + 1}
                </Box>
                <Box
                  component="span"
                  sx={{
                    color: getLogLineColor(line),
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                  }}
                >
                  {line}
                </Box>
              </Box>
            ))
          )}
        </Box>
      </Paper>
    </Box>
  );
};

export default DuckSettings;
