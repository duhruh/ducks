import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import CropSquareRoundedIcon from "@mui/icons-material/CropSquareRounded";
import FilterNoneRoundedIcon from "@mui/icons-material/FilterNoneRounded";
import RemoveRoundedIcon from "@mui/icons-material/RemoveRounded";
import SystemUpdateAltRoundedIcon from "@mui/icons-material/SystemUpdateAltRounded";
import { Box, Button, ButtonBase, IconButton, Tooltip, Typography } from "@mui/material";
import { styled } from "@mui/material/styles";
import { shallowEqual, useSelector } from "react-redux";
import { isCloudAccountsEnabled } from "../config/features";
import {
  closeWindow,
  lowerWindow,
  windowMaximize,
} from "../reducers/window";
import {
  selectAuth,
  selectDucks,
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
  shouldForwardProp: (prop) => prop !== "active",
})<{ active?: boolean }>(({ active }) => ({
  overflow: "visible",
  height: "24px",
  width: "24px",
  flexShrink: 0,
  transition: "filter 0.25s ease",
  ".duck": {
    stroke: active ? DECK_COLORS.yellowLight : "#64748b",
    transition: "stroke 0.25s ease",
  },
  filter: active ? "drop-shadow(0 0 8px rgba(255, 212, 59, 0.85))" : "none",
  ".duck-body,.duck-wing": {
    strokeWidth: "33px",
  },
  ".duck-eye": {
    fill: active ? DECK_COLORS.yellowLight : "#64748b",
    strokeWidth: "0",
    transition: "fill 0.25s ease",
  },
}));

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
  const dispatch = useAppDispatch();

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
          title={
            ducks.isRunning
              ? "Engine Running"
              : isDemoActive
              ? "Demo Mode Active"
              : "Engine Stopped"
          }
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "78px",
            height: "100%",
            flexShrink: 0,
          }}
        >
          <StyledDucksLogo active={isEngineLit} />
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
    </StyledTopBar>
  );
};

export default TopBar;
