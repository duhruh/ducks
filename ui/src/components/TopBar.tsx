import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import CropSquareRoundedIcon from "@mui/icons-material/CropSquareRounded";
import FilterNoneRoundedIcon from "@mui/icons-material/FilterNoneRounded";
import PianoRoundedIcon from "@mui/icons-material/PianoRounded";
import RemoveRoundedIcon from "@mui/icons-material/RemoveRounded";
import SystemUpdateAltRoundedIcon from "@mui/icons-material/SystemUpdateAltRounded";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  IconButton,
  Snackbar,
  Tooltip,
  Typography,
} from "@mui/material";
import { styled } from "@mui/material/styles";
import { useEffect, useRef, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { isCloudAccountsEnabled } from "../config/features";
import { useMidiLearn } from "../contexts/MidiContext";
import { setMidiEnabled } from "../reducers/midi";
import { setDeveloperMode } from "../reducers/settings";
import {
  closeWindow,
  lowerWindow,
  windowMaximize,
} from "../reducers/window";
import { midiService } from "../services/MidiService";
import {
  selectAuth,
  selectDucks,
  selectMidi,
  selectSettings,
  selectWindow,
  useAppDispatch,
} from "../store/hooks";
import { DECK_COLORS } from "../theme";
import type { UpdateStatus } from "../types/ducksApi";
import DuckSvg from "./ducksStroke.svg?react";

const StyledTopBar = styled(Box)({
  height: "40px",
  flexShrink: 0,
  backgroundColor: DECK_COLORS.shell,
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
  width: "100%",
  userSelect: "none",
});

const DragRegion = styled(Box)({
  ["WebkitAppRegion" as string]: "drag",
  display: "flex",
  alignItems: "center",
  flexGrow: 1,
  height: "100%",
  minWidth: 0,
});

const StyledDucksLogo = styled(DuckSvg, {
  shouldForwardProp: (prop) => prop !== "active" && prop !== "developerMode",
})<{ active?: boolean; developerMode?: boolean }>(({ active, developerMode }) => {
  const color = developerMode
    ? active
      ? "#00e5ff"
      : "#38bdf8"
    : active
    ? DECK_COLORS.yellowLight
    : "#64748b";
  const filter = developerMode
    ? active
      ? "drop-shadow(0 0 8px rgba(0, 229, 255, 0.95)) drop-shadow(0 0 16px rgba(41, 121, 255, 0.65))"
      : "drop-shadow(0 0 6px rgba(56, 189, 248, 0.8))"
    : active
    ? "drop-shadow(0 0 8px rgba(255, 212, 59, 0.85))"
    : "none";
  return {
    overflow: "visible",
    height: "24px",
    width: "24px",
    flexShrink: 0,
    transition: "filter 0.25s ease",
    ".duck": {
      stroke: color,
      transition: "stroke 0.25s ease",
    },
    filter,
    ".duck-body,.duck-wing": {
      strokeWidth: "33px",
    },
    ".duck-eye": {
      fill: color,
      strokeWidth: "0",
      transition: "fill 0.25s ease",
    },
  };
});

const WindowControlButton = styled(IconButton, {
  shouldForwardProp: (prop) => prop !== "isClose",
})<{ isClose?: boolean }>(({ isClose }) => ({
  ["WebkitAppRegion" as string]: "no-drag",
  width: "44px",
  height: "40px",
  borderRadius: 0,
  color: "#94a3b8",
  transition: "background-color 0.15s ease, color 0.15s ease",
  "&:hover": {
    backgroundColor: isClose
      ? DECK_COLORS.red
      : "rgba(148, 163, 184, 0.12)",
    color: "#ffffff",
  },
}));

export interface TopBarProps {
  updateStatus?: UpdateStatus;
  onOpenUpdateDialog?: () => void;
  onToggleEngine?: () => void;
}

const TopBar = ({
  updateStatus,
  onOpenUpdateDialog,
  onToggleEngine,
}: TopBarProps) => {
  const win = useSelector(selectWindow, shallowEqual);
  const auth = useSelector(selectAuth, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);
  const midi = useSelector(selectMidi, shallowEqual);
  const settings = useSelector(selectSettings, shallowEqual);
  const dispatch = useAppDispatch();
  const { midiMapMode, toggleMidiMapMode } = useMidiLearn();
  const midiCount =
    Object.keys(midi?.mappings ?? {}).length +
    Object.keys(midi?.hotkeys ?? {}).length;
  const midiEnabled = midi?.enabled ?? true;
  const developerMode = Boolean(settings?.ducks?.developerMode);

  const duckClickCountRef = useRef(0);
  const duckClickTimerRef = useRef<number | null>(null);
  const [devToast, setDevToast] = useState<{
    open: boolean;
    message: string;
    enabled: boolean;
  }>({ open: false, message: "", enabled: false });

  useEffect(() => {
    return () => {
      if (duckClickTimerRef.current !== null) {
        window.clearTimeout(duckClickTimerRef.current);
      }
    };
  }, []);

  const handleDuckLogoClick = () => {
    if (duckClickTimerRef.current !== null) {
      window.clearTimeout(duckClickTimerRef.current);
      duckClickTimerRef.current = null;
    }
    duckClickCountRef.current += 1;
    if (duckClickCountRef.current >= 10) {
      duckClickCountRef.current = 0;
      const next = !developerMode;
      dispatch(setDeveloperMode(next));
      setDevToast({
        open: true,
        message: next ? "Developer Mode enabled" : "Developer Mode disabled",
        enabled: next,
      });
    } else {
      duckClickTimerRef.current = window.setTimeout(() => {
        duckClickCountRef.current = 0;
        duckClickTimerRef.current = null;
      }, 4000);
    }
  };

  const handleToggleMidiPower = () => {
    const next = !midiEnabled;
    dispatch(setMidiEnabled(next));
    if (next) {
      void midiService.initialize();
    }
  };

  const cloudAccountsEnabled = isCloudAccountsEnabled();
  const isDemoActive = cloudAccountsEnabled && auth.isDemo;
  const isEngineLit = ducks.isRunning || isDemoActive;
  const showUpdatePill =
    updateStatus &&
    (updateStatus.phase === "available" ||
      updateStatus.phase === "downloading" ||
      updateStatus.phase === "ready");
  const updatePillLabel =
    updateStatus?.phase === "ready"
      ? "Restart to Update"
      : updateStatus?.phase === "downloading"
      ? `Updating ${Math.round(updateStatus.progress ?? 0)}%`
      : updateStatus?.targetVersion
      ? `Update v${updateStatus.targetVersion}`
      : "Update Available";

  let statusLabel = "STANDBY";
  let statusColor = "#64748b";
  let statusBg = "rgba(100, 116, 139, 0.12)";
  let statusBorder = "rgba(100, 116, 139, 0.25)";
  let dotGlow = "none";

  if (ducks.isRunning) {
    statusLabel = "ENGINE LIVE";
    statusColor = DECK_COLORS.ledGreen;
    statusBg = "rgba(34, 197, 94, 0.12)";
    statusBorder = "rgba(34, 197, 94, 0.35)";
    dotGlow = "0 0 8px rgba(0, 230, 57, 0.9)";
  } else if (ducks.isStarted) {
    statusLabel = "STARTING...";
    statusColor = DECK_COLORS.yellow;
    statusBg = "rgba(255, 212, 59, 0.12)";
    statusBorder = "rgba(255, 212, 59, 0.35)";
    dotGlow = "0 0 8px rgba(255, 212, 59, 0.85)";
  } else if (isDemoActive) {
    statusLabel = "DEMO MODE";
    statusColor = DECK_COLORS.yellow;
    statusBg = "rgba(255, 212, 59, 0.12)";
    statusBorder = "rgba(255, 212, 59, 0.35)";
    dotGlow = "0 0 8px rgba(255, 212, 59, 0.85)";
  } else if (cloudAccountsEnabled && auth.isOffline) {
    statusLabel = "OFFLINE";
    statusColor = "#94a3b8";
    statusBg = "rgba(148, 163, 184, 0.1)";
    statusBorder = "rgba(148, 163, 184, 0.22)";
  }

  return (
    <StyledTopBar data-testid="topbar">
      <DragRegion sx={{ justifyContent: "space-between", pl: 0, pr: 0 }}>
        <Box
          data-testid="topbar-duck-logo"
          onClick={handleDuckLogoClick}
          title={`${
            ducks.isRunning
              ? "Engine Running"
              : isDemoActive
              ? "Demo Mode Active"
              : "Engine Stopped"
          }${developerMode ? " · Developer Mode" : ""}`}
          sx={{
            ["WebkitAppRegion" as string]: "no-drag",
            cursor: "default",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "78px",
            height: "100%",
            flexShrink: 0,
          }}
        >
          <StyledDucksLogo
            active={isEngineLit}
            developerMode={developerMode}
            data-testid="topbar-duck-svg"
            data-developer-mode={developerMode ? "true" : "false"}
          />
        </Box>

        {(!cloudAccountsEnabled || auth.isLoggedIn) && (
          <Tooltip
            title={
              onToggleEngine
                ? ducks.isRunning || ducks.isStarted
                  ? "Click to stop audio engine"
                  : "Click to start audio engine"
                : statusLabel
            }
          >
            <ButtonBase
              onClick={onToggleEngine}
              disabled={!onToggleEngine}
              data-testid="topbar-engine-toggle"
              aria-label={
                ducks.isRunning || ducks.isStarted
                  ? "Stop audio engine"
                  : "Start audio engine"
              }
              sx={{
                ["WebkitAppRegion" as string]: "no-drag",
                display: "flex",
                alignItems: "center",
                gap: 0.75,
                px: 1.25,
                py: 0.35,
                borderRadius: "999px",
                backgroundColor: statusBg,
                border: `1px solid ${statusBorder}`,
                cursor: onToggleEngine ? "pointer" : "default",
                transition: "background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease",
                "&:hover": onToggleEngine
                  ? {
                      borderColor: statusColor,
                      backgroundColor:
                        ducks.isRunning
                          ? "rgba(34, 197, 94, 0.2)"
                          : ducks.isStarted
                          ? "rgba(255, 212, 59, 0.2)"
                          : "rgba(148, 163, 184, 0.22)",
                    }
                  : undefined,
                "&:active": onToggleEngine ? { transform: "scale(0.97)" } : undefined,
              }}
            >
              <Box
                sx={{
                  width: "6px",
                  height: "6px",
                  borderRadius: "50%",
                  backgroundColor: statusColor,
                  boxShadow: dotGlow,
                }}
              />
              <Typography
                className="font-mono"
                sx={{
                  fontSize: "0.66rem",
                  fontWeight: 700,
                  letterSpacing: "0.1em",
                  color: statusColor,
                  lineHeight: 1,
                }}
              >
                {statusLabel}
              </Typography>
            </ButtonBase>
          </Tooltip>
        )}

        <Box sx={{ width: "78px", flexShrink: 0 }} />
      </DragRegion>

      {(!cloudAccountsEnabled || auth.isLoggedIn) && (
        <Box
          role="group"
          aria-label="Controls and Hotkeys"
          sx={{
            ["WebkitAppRegion" as string]: "no-drag",
            mr: 1,
            height: 24,
            borderRadius: "999px",
            display: "inline-flex",
            alignItems: "center",
            overflow: "hidden",
            bgcolor: midiMapMode
              ? "rgba(41, 121, 255, 0.2)"
              : "rgba(148, 163, 184, 0.1)",
            border: `1px solid ${
              midiMapMode
                ? "rgba(96, 165, 250, 0.75)"
                : midiEnabled && midiCount > 0
                ? "rgba(34, 211, 238, 0.4)"
                : "rgba(148, 163, 184, 0.24)"
            }`,
            transition: "border-color 120ms ease, background-color 120ms ease",
          }}
        >
          <Tooltip
            title={
              midiEnabled
                ? "Turn Controls & Hotkeys Off"
                : "Turn Controls & Hotkeys On"
            }
          >
            <ButtonBase
              onClick={handleToggleMidiPower}
              data-testid="topbar-midi-power"
              aria-label={
                midiEnabled
                  ? "Turn Controls & Hotkeys Off"
                  : "Turn Controls & Hotkeys On"
              }
              aria-pressed={midiEnabled}
              sx={{
                height: "100%",
                pl: 0.9,
                pr: 0.7,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                borderRight: "1px solid rgba(148, 163, 184, 0.22)",
                transition: "background-color 120ms ease",
                "&:hover": {
                  bgcolor: "rgba(148, 163, 184, 0.18)",
                },
              }}
            >
              <Box
                component="span"
                sx={{
                  width: 7,
                  height: 7,
                  borderRadius: "50%",
                  bgcolor: midiEnabled ? DECK_COLORS.ledGreen : "#64748b",
                  boxShadow: midiEnabled
                    ? `0 0 7px ${DECK_COLORS.ledGreen}`
                    : "none",
                  transition: "background-color 140ms ease, box-shadow 140ms ease",
                }}
              />
            </ButtonBase>
          </Tooltip>

          <Tooltip
            title={
              midiMapMode
                ? "Close Controls & Hotkeys panel"
                : "Bind keyboard hotkeys and hardware MIDI controls across Home, Mixer, Soundboard & Patchbay"
            }
          >
            <ButtonBase
              onClick={toggleMidiMapMode}
              data-testid="topbar-midi-toggle"
              aria-pressed={midiMapMode}
              sx={{
                height: "100%",
                pl: 0.8,
                pr: 1.05,
                display: "inline-flex",
                alignItems: "center",
                gap: 0.55,
                fontSize: "0.66rem",
                fontWeight: 700,
                whiteSpace: "nowrap",
                color: midiMapMode
                  ? "#f8fafc"
                  : midiEnabled
                  ? "#dbeafe"
                  : "#94a3b8",
                bgcolor: midiMapMode
                  ? "rgba(41, 121, 255, 0.42)"
                  : "transparent",
                transition: "background-color 120ms ease, color 120ms ease",
                "&:hover": {
                  bgcolor: midiMapMode
                    ? "rgba(41, 121, 255, 0.54)"
                    : "rgba(148, 163, 184, 0.16)",
                },
              }}
            >
              <PianoRoundedIcon sx={{ fontSize: 13 }} />
              <span>{midiCount > 0 ? `Controls · ${midiCount}` : "Controls"}</span>
            </ButtonBase>
          </Tooltip>
        </Box>
      )}

      {showUpdatePill && onOpenUpdateDialog && (
        <Button
          size="small"
          startIcon={<SystemUpdateAltRoundedIcon sx={{ fontSize: 14 }} />}
          onClick={onOpenUpdateDialog}
          data-testid="topbar-update-button"
          className={
            updateStatus?.phase === "ready" || updateStatus?.phase === "available"
              ? "ducks-update-pill-pulse"
              : undefined
          }
          sx={{
            ["WebkitAppRegion" as string]: "no-drag",
            mr: 1.25,
            px: 1.25,
            py: 0.35,
            minHeight: 24,
            borderRadius: "999px",
            fontSize: "0.7rem",
            fontWeight: 700,
            letterSpacing: "0.02em",
            textTransform: "none",
            whiteSpace: "nowrap",
            color:
              updateStatus?.phase === "ready" ? "#05080d" : DECK_COLORS.yellowLight,
            bgcolor:
              updateStatus?.phase === "ready"
                ? DECK_COLORS.ledGreen
                : "rgba(255, 212, 59, 0.14)",
            border:
              updateStatus?.phase === "ready"
                ? `1px solid ${DECK_COLORS.ledGreen}`
                : "1px solid rgba(255, 212, 59, 0.42)",
            "&:hover": {
              bgcolor:
                updateStatus?.phase === "ready"
                  ? "#16a34a"
                  : "rgba(255, 212, 59, 0.24)",
            },
          }}
        >
          {updatePillLabel}
        </Button>
      )}

      <Box
        aria-label="Window controls"
        sx={{ display: "flex", alignItems: "center", height: "100%", flexShrink: 0 }}
      >
        <WindowControlButton
          aria-label="remove"
          size="small"
          title="Minimize"
          onClick={() => dispatch(lowerWindow())}
          data-testid="lower-button"
        >
          <RemoveRoundedIcon sx={{ fontSize: 18 }} />
        </WindowControlButton>
        <WindowControlButton
          size="small"
          aria-label={win.isMaximized ? "restoreDown" : "cropSquare"}
          title={win.isMaximized ? "Restore Down" : "Maximize"}
          onClick={() => dispatch(windowMaximize())}
          data-testid="min-max-button"
        >
          {win.isMaximized ? (
            <FilterNoneRoundedIcon sx={{ fontSize: 13 }} />
          ) : (
            <CropSquareRoundedIcon sx={{ fontSize: 16 }} />
          )}
        </WindowControlButton>
        <WindowControlButton
          aria-label="clear"
          size="small"
          isClose
          onClick={() => dispatch(closeWindow())}
          title="Minimize to tray"
          data-testid="close-button"
        >
          <CloseRoundedIcon sx={{ fontSize: 18 }} />
        </WindowControlButton>
      </Box>

      <Snackbar
        open={devToast.open}
        autoHideDuration={3500}
        onClose={() => setDevToast((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          data-testid="developer-mode-toast"
          severity={devToast.enabled ? "info" : "warning"}
          icon={false}
          onClose={() => setDevToast((prev) => ({ ...prev, open: false }))}
          sx={{
            py: 0.4,
            px: 1.5,
            borderRadius: "10px",
            bgcolor: "#09172e",
            color: devToast.enabled ? "#00e5ff" : "#cbd5e1",
            border: `1px solid ${
              devToast.enabled
                ? "rgba(0, 229, 255, 0.45)"
                : "rgba(148, 163, 184, 0.3)"
            }`,
            boxShadow: "0 10px 28px rgba(0, 0, 0, 0.5)",
            fontSize: "0.75rem",
            fontWeight: 700,
            alignItems: "center",
            "& .MuiAlert-action": { pt: 0, pl: 1 },
          }}
        >
          {devToast.message}
        </Alert>
      </Snackbar>
    </StyledTopBar>
  );
};

export default TopBar;
