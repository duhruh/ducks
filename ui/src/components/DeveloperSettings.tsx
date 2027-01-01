import SaveIcon from "@mui/icons-material/Save";
import {
  Box,
  Button,
  Chip,
  Paper,
  TextField,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useState } from "react";
import type { DucksState } from "../reducers/ducks";
import {
  getDefaultAuthEndpoint,
  getDefaultGraphEndpoint,
  resolveAuthEndpoint,
  resolveGraphEndpoint,
  type SettingsState,
} from "../reducers/settings";
import type { EngineDefaults, EngineVariant } from "../types/ducksApi";

export interface DeveloperSettingsProps {
  settings: SettingsState;
  ducks: DucksState;
  cloudAccountsEnabled: boolean;
  onTurnOffDeveloperMode: () => void;
  onRestart: () => void;
  updateProcessConfig: (exe: string, configPath: string) => void;
  initializeClient: (endpoint: string) => void;
  onSetExe: (exe: string) => void;
  onSetConfigPath: (configPath: string) => void;
  onSelectEngineVariant?: (variant: EngineVariant) => void;
  onSetAudioEndpoint: (endpoint: string) => void;
  onSetAuthEndpoint?: (endpoint: string) => void;
  onSetGraphEndpoint?: (endpoint: string) => void;
  onResetBackendEndpoints?: () => void;
}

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

const DeveloperSettings = ({
  settings,
  ducks,
  cloudAccountsEnabled,
  onTurnOffDeveloperMode,
  onRestart,
  updateProcessConfig,
  initializeClient,
  onSetExe,
  onSetConfigPath,
  onSelectEngineVariant,
  onSetAudioEndpoint,
  onSetAuthEndpoint,
  onSetGraphEndpoint,
  onResetBackendEndpoints,
}: DeveloperSettingsProps) => {
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [defaults] = useState<EngineDefaults | null>(
    () => window.ducksApi?.process?.getDefaults?.() ?? null
  );

  const defaultAuthEndpoint = getDefaultAuthEndpoint();
  const defaultGraphEndpoint = getDefaultGraphEndpoint();
  const hasEndpointOverride = Boolean(
    settings.ducks.endpoints.auth.trim() ||
      settings.ducks.endpoints.graph.trim()
  );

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
      : settings.ducks.engineVariant ??
        defaults?.engines?.activeDefault ??
        "native";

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

  const handleSave = () => {
    updateProcessConfig(settings.ducks.exe, settings.ducks.configPath);
    if (ducks.isRunning) {
      initializeClient(settings.ducks.endpoints.audio);
    }
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 2000);
  };

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 2.25,
        height: "100%",
        overflowY: "auto",
        scrollbarGutter: "stable",
        pr: 0.5,
        pb: 4,
      }}
    >
      {/* Developer Mode Banner */}
      <Paper
        elevation={0}
        sx={{
          p: 2.25,
          borderRadius: "12px",
          background: "linear-gradient(135deg, #1d3f73 0%, #16325b 100%)",
          border: `1px solid ${alpha("#ffd43b", 0.38)}`,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1.5,
          backgroundImage: "none",
        }}
      >
        <Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.4 }}>
            <Chip
              label="Developer Mode"
              data-testid="developer-mode-badge"
              size="small"
              sx={{
                height: 22,
                bgcolor: alpha("#ffd43b", 0.14),
                color: "#ffd43b",
                border: "1px solid rgba(255, 212, 59, 0.42)",
                fontWeight: 700,
                fontSize: "0.7rem",
              }}
            />
            <Typography
              variant="subtitle1"
              sx={{ fontWeight: 800, color: "#f8fafc" }}
            >
              Developer Options
            </Typography>
          </Box>
          <Typography variant="caption" sx={{ color: "#b6cbe6" }}>
            Advanced engine overrides, self-hosted API URLs, and updater preview
            tools.
          </Typography>
        </Box>
        <Button
          size="small"
          variant="outlined"
          data-testid="developer-mode-turn-off"
          onClick={onTurnOffDeveloperMode}
          sx={{
            px: 1.5,
            py: 0.65,
            textTransform: "none",
            fontSize: "0.78rem",
            fontWeight: 700,
            borderRadius: "8px",
            borderColor: "rgba(148, 163, 184, 0.35)",
            color: "#cbd5e1",
            "&:hover": {
              borderColor: "#f8fafc",
              color: "#f8fafc",
              bgcolor: "rgba(148, 163, 184, 0.12)",
            },
          }}
        >
          Turn Off
        </Button>
      </Paper>

      {/* Engine Configuration Card */}
      <Paper
        elevation={0}
        data-testid="engine-config-card"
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
            gap: 1.5,
            mb: 2,
          }}
        >
          <Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Typography
                variant="subtitle1"
                sx={{ fontWeight: 700, color: "#f1f5f9" }}
              >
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
              Leave paths blank to automatically use the bundled Ducks engine
              &amp; default config.
            </Typography>
          </Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            {(settings.ducks.exe || settings.ducks.configPath) &&
              defaults?.isBundled && (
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

        {defaults?.engines?.juce && defaults?.engines?.native && (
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
              <Typography
                variant="body2"
                sx={{ fontWeight: 700, color: "#f1f5f9" }}
              >
                Engine Backend
              </Typography>
              <Typography variant="caption" sx={{ color: "#94a3b8" }}>
                Choose which audio engine Ducks runs. Switching restarts the
                audio engine automatically.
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
                    activeEngineVariant === "native"
                      ? "#ffd43b"
                      : "transparent",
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
        </Box>
      </Paper>

      {/* Backend & Network Card */}
      {cloudAccountsEnabled && (
        <Paper
          elevation={0}
          data-testid="backend-network-card"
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
              gap: 1.5,
              mb: 2.25,
            }}
          >
            <Box>
              <Typography
                variant="subtitle1"
                sx={{ fontWeight: 700, color: "#f1f5f9", mb: 0.4 }}
              >
                Backend &amp; Network
              </Typography>
              <Typography variant="caption" sx={{ color: "#94a3b8" }}>
                Optional REST API base URL overrides. Leave blank to use the
                built-in defaults.
              </Typography>
            </Box>
            {hasEndpointOverride && onResetBackendEndpoints && (
              <Button
                size="small"
                variant="outlined"
                data-testid="reset-backend-endpoints-button"
                onClick={onResetBackendEndpoints}
                sx={{
                  textTransform: "none",
                  borderRadius: "8px",
                  borderColor: "rgba(148, 163, 184, 0.3)",
                  color: "#cbd5e1",
                  "&:hover": {
                    borderColor: "#60a5fa",
                    color: "#f8fafc",
                    bgcolor: "rgba(59, 130, 246, 0.12)",
                  },
                }}
              >
                Reset to Default
              </Button>
            )}
          </Box>

          <Box sx={{ display: "flex", flexDirection: "column", gap: 2.25 }}>
            <TextField
              id="auth-server-address"
              label="Auth Service URL"
              placeholder={defaultAuthEndpoint}
              variant="outlined"
              size="small"
              fullWidth
              InputLabelProps={{ shrink: true }}
              onChange={(e) => onSetAuthEndpoint?.(e.target.value)}
              value={settings.ducks.endpoints.auth}
              sx={fieldSx}
            />
            <TextField
              id="graph-server-address"
              label="Graph Service URL"
              placeholder={defaultGraphEndpoint}
              variant="outlined"
              size="small"
              fullWidth
              InputLabelProps={{ shrink: true }}
              onChange={(e) => onSetGraphEndpoint?.(e.target.value)}
              value={settings.ducks.endpoints.graph}
              sx={fieldSx}
            />
          </Box>

          <Box
            data-testid="effective-backend-endpoints"
            sx={{
              mt: 2,
              px: 1.5,
              py: 1,
              borderRadius: "8px",
              bgcolor: "#102544",
              border: "1px solid rgba(147, 197, 253, 0.16)",
              display: "flex",
              flexDirection: "column",
              gap: 0.35,
            }}
          >
            <Typography
              variant="caption"
              sx={{
                color: "#94a3b8",
                fontFamily:
                  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontSize: "0.72rem",
              }}
            >
              Effective Auth: {resolveAuthEndpoint(settings.ducks.endpoints.auth)}
            </Typography>
            <Typography
              variant="caption"
              sx={{
                color: "#94a3b8",
                fontFamily:
                  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontSize: "0.72rem",
              }}
            >
              Effective Graph:{" "}
              {resolveGraphEndpoint(settings.ducks.endpoints.graph)}
            </Typography>
          </Box>
        </Paper>
      )}

      {/* UI & Updater Tools Card */}
      <Paper
        elevation={0}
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
          <Typography
            variant="subtitle1"
            sx={{ fontWeight: 700, color: "#f1f5f9" }}
          >
            UI &amp; Updater Tools
          </Typography>
          <Typography variant="caption" sx={{ color: "#94a3b8" }}>
            Preview updater surfaces and test release UI states locally.
          </Typography>
        </Box>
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
      </Paper>
    </Box>
  );
};

export default DeveloperSettings;
