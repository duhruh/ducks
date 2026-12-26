import GraphicEqRoundedIcon from "@mui/icons-material/GraphicEqRounded";
import MicOffRoundedIcon from "@mui/icons-material/MicOffRounded";
import MicRoundedIcon from "@mui/icons-material/MicRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import PowerSettingsNewRoundedIcon from "@mui/icons-material/PowerSettingsNewRounded";
import { Box, Button, ButtonBase, Chip, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { DECK_COLORS } from "../theme";
import type { TrayEngineState } from "../types/ducksApi";
import DucksAnimatedLogo, { type DucksLogoMode } from "./DucksAnimatedLogo";

const DEFAULT_TRAY_STATE: TrayEngineState = {
  isStarted: false,
  isRunning: false,
  deviceName: "",
  sampleRate: 0,
  activeGraphId: "",
  isMuted: false,
  isFxBypassed: false,
  peakDb: -60,
  presets: [],
};

function peakDbToPercent(peakDb: number | undefined): number {
  if (typeof peakDb !== "number" || !Number.isFinite(peakDb)) {
    return 0;
  }
  const clamped = Math.max(-60, Math.min(0, peakDb));
  return ((clamped + 60) / 60) * 100;
}

function formatSubtitle(state: TrayEngineState): string {
  if (state.isRunning) {
    if (state.activeGraphId) {
      return state.activeGraphId;
    }
    if (state.deviceName) {
      const rateSuffix =
        state.sampleRate > 0
          ? ` · ${(state.sampleRate / 1000).toFixed(1)} kHz`
          : "";
      return `${state.deviceName}${rateSuffix}`;
    }
    return "Audio engine active";
  }

  if (state.isStarted) {
    return "Initializing audio engine...";
  }

  if (state.activeGraphId) {
    return `Will resume "${state.activeGraphId}"`;
  }

  return "Click to start engine";
}

const TrayPopover = () => {
  const [state, setState] = useState<TrayEngineState>(DEFAULT_TRAY_STATE);

  useEffect(() => {
    document.documentElement.classList.add("ducks-splash-mode");
    document.body.classList.add("ducks-splash-mode");

    let mounted = true;
    const trayApi = window.ducksApi?.tray;

    trayApi
      ?.getState()
      .then((initial) => {
        if (mounted && initial) {
          setState(initial);
        }
      })
      .catch(() => {});

    const unsubscribe = trayApi?.onStateChange((next) => {
      if (mounted && next) {
        setState(next);
      }
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        trayApi?.hidePopover();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      mounted = false;
      unsubscribe?.();
      window.removeEventListener("keydown", onKeyDown);
      document.documentElement.classList.remove("ducks-splash-mode");
      document.body.classList.remove("ducks-splash-mode");
    };
  }, []);

  const isStarting = state.isStarted && !state.isRunning;
  const logoMode: DucksLogoMode = state.isRunning
    ? "ready"
    : isStarting
    ? "indeterminate"
    : "idle";

  const statusLabel = state.isRunning
    ? "LIVE"
    : isStarting
    ? "STARTING"
    : "STANDBY";

  const statusTitle = state.isRunning
    ? "Engine Live"
    : isStarting
    ? "Starting Engine..."
    : "Engine Off";

  const accentColor = state.isRunning
    ? DECK_COLORS.ledGreen
    : isStarting
    ? DECK_COLORS.yellow
    : "#64748b";

  const borderColor = state.isRunning
    ? "rgba(0, 230, 57, 0.32)"
    : isStarting
    ? "rgba(255, 212, 59, 0.32)"
    : "rgba(148, 163, 184, 0.22)";

  const subtitle = formatSubtitle(state);
  const peakPercent =
    state.isRunning && !state.isMuted ? peakDbToPercent(state.peakDb) : 0;
  const presets = state.presets ?? [];

  return (
    <Box
      data-testid="tray-popover"
      sx={{
        width: "100vw",
        height: "100vh",
        p: "12px",
        boxSizing: "border-box",
        backgroundColor: "transparent",
        display: "flex",
        alignItems: "stretch",
        justifyContent: "stretch",
        userSelect: "none",
        overflow: "hidden",
      }}
    >
      <Box
        sx={{
          flexGrow: 1,
          borderRadius: "18px",
          background: "linear-gradient(180deg, #13284a 0%, #091529 100%)",
          border: `1px solid ${borderColor}`,
          boxShadow: "0 12px 28px rgba(0, 0, 0, 0.52)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          transition: "border-color 240ms ease",
        }}
      >
        {/* Header */}
        <Box
          sx={{
            px: 2,
            pt: 1.5,
            pb: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Box
              sx={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                backgroundColor: accentColor,
                boxShadow:
                  state.isRunning || isStarting
                    ? `0 0 8px ${accentColor}`
                    : "none",
                transition: "background-color 240ms ease, box-shadow 240ms ease",
              }}
            />
            <Typography
              className="font-mono"
              sx={{
                fontSize: "0.72rem",
                fontWeight: 700,
                letterSpacing: "0.14em",
                color: "#e2e8f0",
              }}
            >
              DUCKS
            </Typography>
          </Box>
          <Chip
            size="small"
            label={statusLabel}
            sx={{
              height: 20,
              fontSize: "0.6rem",
              fontWeight: 800,
              letterSpacing: "0.08em",
              color: accentColor,
              backgroundColor: state.isRunning
                ? "rgba(0, 230, 57, 0.12)"
                : isStarting
                ? "rgba(255, 212, 59, 0.12)"
                : "rgba(100, 116, 139, 0.14)",
              border: `1px solid ${accentColor}44`,
            }}
          />
        </Box>

        {/* Center Hero Power Button */}
        <Box
          sx={{
            flexGrow: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            px: 2,
            pb: 1,
            gap: 1,
          }}
        >
          <ButtonBase
            data-testid="tray-power-button"
            aria-label={
              state.isRunning || isStarting
                ? "Stop Ducks Engine"
                : "Start Ducks Engine"
            }
            onClick={() => window.ducksApi?.tray?.toggleEngine()}
            sx={{
              borderRadius: "50%",
              p: 0.75,
              transition: "transform 160ms cubic-bezier(0.2, 0, 0, 1)",
              "&:hover": {
                transform: "scale(1.035)",
              },
              "&:active": {
                transform: "scale(0.98)",
              },
              "&.Mui-focusVisible": {
                outline: "2px solid #60a5fa",
                outlineOffset: 3,
              },
            }}
          >
            <DucksAnimatedLogo size={110} mode={logoMode} />
          </ButtonBase>

          <Box sx={{ textAlign: "center", maxWidth: "100%", px: 1 }}>
            <Typography
              sx={{
                fontSize: "1rem",
                fontWeight: 700,
                color: "#f8fafc",
                lineHeight: 1.25,
                mb: 0.35,
              }}
            >
              {statusTitle}
            </Typography>
            <Typography
              title={subtitle}
              noWrap
              sx={{
                fontSize: "0.75rem",
                color: "#94a3b8",
                maxWidth: 236,
              }}
            >
              {subtitle}
            </Typography>
          </Box>

          {/* Mini Peak Level Bar */}
          <Box
            data-testid="tray-peak-meter"
            sx={{
              width: "100%",
              px: 0.5,
              display: "flex",
              flexDirection: "column",
              gap: 0.4,
            }}
          >
            <Box
              sx={{
                height: 6,
                width: "100%",
                borderRadius: "999px",
                backgroundColor: "rgba(5, 11, 22, 0.72)",
                border: "1px solid rgba(148, 163, 184, 0.16)",
                overflow: "hidden",
              }}
            >
              <Box
                data-testid="tray-peak-meter-fill"
                sx={{
                  height: "100%",
                  width: `${peakPercent}%`,
                  borderRadius: "999px",
                  background:
                    "linear-gradient(90deg, #22c55e 0%, #22c55e 62%, #ffd43b 82%, #f43f5e 100%)",
                  backgroundSize: "220px 100%",
                  transition: "width 90ms linear",
                }}
              />
            </Box>
          </Box>

          {/* Quick Mute / Bypass Pill Controls */}
          <Box
            sx={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              gap: 1,
              px: 0.5,
            }}
          >
            <Button
              size="small"
              data-testid="tray-mute-button"
              aria-pressed={Boolean(state.isMuted)}
              startIcon={
                state.isMuted ? (
                  <MicOffRoundedIcon sx={{ fontSize: 15 }} />
                ) : (
                  <MicRoundedIcon sx={{ fontSize: 15 }} />
                )
              }
              onClick={() => window.ducksApi?.tray?.toggleMute?.()}
              sx={{
                flex: 1,
                borderRadius: "999px",
                textTransform: "none",
                fontWeight: 700,
                fontSize: "0.72rem",
                py: 0.45,
                color: state.isMuted ? "#fecdd3" : "#cbd5e1",
                backgroundColor: state.isMuted
                  ? "rgba(244, 63, 94, 0.24)"
                  : "rgba(15, 23, 42, 0.55)",
                border: `1px solid ${
                  state.isMuted
                    ? "rgba(244, 63, 94, 0.65)"
                    : "rgba(148, 163, 184, 0.22)"
                }`,
                "&:hover": {
                  backgroundColor: state.isMuted
                    ? "rgba(244, 63, 94, 0.34)"
                    : "rgba(51, 65, 85, 0.55)",
                },
              }}
            >
              {state.isMuted ? "Muted" : "Mute Mic"}
            </Button>
            <Button
              size="small"
              data-testid="tray-bypass-button"
              aria-pressed={Boolean(state.isFxBypassed)}
              startIcon={<GraphicEqRoundedIcon sx={{ fontSize: 15 }} />}
              onClick={() => window.ducksApi?.tray?.toggleBypass?.()}
              sx={{
                flex: 1,
                borderRadius: "999px",
                textTransform: "none",
                fontWeight: 700,
                fontSize: "0.72rem",
                py: 0.45,
                color: state.isFxBypassed ? "#fef08a" : "#cbd5e1",
                backgroundColor: state.isFxBypassed
                  ? "rgba(245, 158, 11, 0.24)"
                  : "rgba(15, 23, 42, 0.55)",
                border: `1px solid ${
                  state.isFxBypassed
                    ? "rgba(245, 158, 11, 0.68)"
                    : "rgba(148, 163, 184, 0.22)"
                }`,
                "&:hover": {
                  backgroundColor: state.isFxBypassed
                    ? "rgba(245, 158, 11, 0.34)"
                    : "rgba(51, 65, 85, 0.55)",
                },
              }}
            >
              {state.isFxBypassed ? "FX Off" : "Bypass FX"}
            </Button>
          </Box>

          {/* Preset Switcher Chips */}
          {presets.length > 0 && (
            <Box
              data-testid="tray-preset-list"
              sx={{
                width: "100%",
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: 0.6,
                px: 0.5,
              }}
            >
              {presets.map((preset) => {
                const isActive = preset.id === state.activeGraphId;
                return (
                  <Chip
                    key={preset.id}
                    size="small"
                    clickable
                    label={preset.name}
                    data-testid={`tray-preset-${preset.id}`}
                    aria-pressed={isActive}
                    onClick={() =>
                      window.ducksApi?.tray?.selectPreset?.(preset.id)
                    }
                    sx={{
                      height: 22,
                      fontSize: "0.66rem",
                      fontWeight: 700,
                      maxWidth: 120,
                      color: isActive ? "#071122" : "#cbd5e1",
                      backgroundColor: isActive
                        ? DECK_COLORS.yellow
                        : "rgba(15, 23, 42, 0.5)",
                      border: `1px solid ${
                        isActive
                          ? DECK_COLORS.yellow
                          : "rgba(148, 163, 184, 0.22)"
                      }`,
                      "&:hover": {
                        backgroundColor: isActive
                          ? "#ffea70"
                          : "rgba(51, 65, 85, 0.65)",
                      },
                    }}
                  />
                );
              })}
            </Box>
          )}
        </Box>

        {/* Footer */}
        <Box
          sx={{
            px: 1.5,
            py: 1.1,
            borderTop: "1px solid rgba(148, 163, 184, 0.14)",
            backgroundColor: "rgba(5, 11, 22, 0.42)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Button
            size="small"
            data-testid="tray-open-button"
            startIcon={<OpenInNewRoundedIcon sx={{ fontSize: 15 }} />}
            onClick={() => window.ducksApi?.tray?.openMainWindow()}
            sx={{
              flexGrow: 1,
              textTransform: "none",
              fontWeight: 600,
              fontSize: "0.76rem",
              color: "#e2e8f0",
              borderRadius: "8px",
              py: 0.55,
              "&:hover": {
                backgroundColor: "rgba(96, 165, 250, 0.14)",
                color: "#ffffff",
              },
            }}
          >
            Open Ducks
          </Button>
          <Button
            size="small"
            data-testid="tray-quit-button"
            startIcon={<PowerSettingsNewRoundedIcon sx={{ fontSize: 15 }} />}
            onClick={() => window.ducksApi?.tray?.quitApp()}
            sx={{
              textTransform: "none",
              fontWeight: 600,
              fontSize: "0.76rem",
              color: "#94a3b8",
              borderRadius: "8px",
              px: 1.5,
              py: 0.55,
              "&:hover": {
                backgroundColor: "rgba(244, 63, 94, 0.16)",
                color: "#fb7185",
              },
            }}
          >
            Quit
          </Button>
        </Box>
      </Box>
    </Box>
  );
};

export default TrayPopover;
