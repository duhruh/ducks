import AutoFixHighRoundedIcon from "@mui/icons-material/AutoFixHighRounded";
import FiberManualRecordRoundedIcon from "@mui/icons-material/FiberManualRecordRounded";
import LoopRoundedIcon from "@mui/icons-material/LoopRounded";
import MicRoundedIcon from "@mui/icons-material/MicRounded";
import StopRoundedIcon from "@mui/icons-material/StopRounded";
import {
  Alert,
  Box,
  Button,
  Chip,
  LinearProgress,
  Paper,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useCallback, useEffect, useState } from "react";
import { services } from "../store";
import { DECK_COLORS } from "../theme";
import type { MicCheckAction, MicCheckResponse } from "../types/models";

export interface MicCheckCardProps {
  compact?: boolean;
  isEngineRunning: boolean;
  activeGraphId?: string;
  onApplyCalibration?: (res: MicCheckResponse) => void;
}

const DEFAULT_STATUS: MicCheckResponse = {
  phase: "idle",
  progress: 0,
  durationSec: 0,
  noiseFloorDb: -60,
  speechRmsDb: -24,
  speechPeakDb: -6,
  suggestedGateThresholdDb: -48,
  suggestedCompThresholdDb: -18,
  suggestedCompMakeupDb: 3,
  suggestedDenoiseStrength: 65,
  hasRecording: false,
};

const ACTIVE_PHASES = new Set(["recording", "calibrating", "looping"]);

function formatDb(value: number): string {
  if (!Number.isFinite(value)) {
    return "-- dB";
  }
  return `${value.toFixed(1)} dB`;
}

const MicCheckCard = ({
  compact = false,
  isEngineRunning,
  activeGraphId,
  onApplyCalibration,
}: MicCheckCardProps) => {
  const [status, setStatus] = useState<MicCheckResponse>(DEFAULT_STATUS);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<MicCheckAction | null>(null);

  const isActive = ACTIVE_PHASES.has(status.phase);
  const showProgress =
    status.phase === "recording" || status.phase === "calibrating";

  const sendAction = useCallback(
    async (action: MicCheckAction, swallowErrors = false) => {
      if (!swallowErrors) {
        setError(null);
        setBusyAction(action);
      }
      try {
        const res = await services.audio.MicCheckControl({ action });
        if (res) {
          setStatus(res);
        }
      } catch (err) {
        if (!swallowErrors) {
          setError(`Mic check action failed: ${String(err)}`);
        }
      } finally {
        if (!swallowErrors) {
          setBusyAction(null);
        }
      }
    },
    []
  );

  // Sync status once when engine starts
  useEffect(() => {
    if (!isEngineRunning) {
      setStatus(DEFAULT_STATUS);
      return;
    }
    void sendAction("MIC_CHECK_STATUS", true);
  }, [isEngineRunning, sendAction]);

  // Poll every 200ms while recording, calibrating, or looping
  useEffect(() => {
    if (!isEngineRunning || !isActive) {
      return;
    }
    const timer = window.setInterval(() => {
      void sendAction("MIC_CHECK_STATUS", true);
    }, 200);
    return () => window.clearInterval(timer);
  }, [isEngineRunning, isActive, sendAction]);

  const progressPct = Math.max(0, Math.min(100, (status.progress || 0) * 100));

  const calibrationPrompt =
    status.phase === "calibrating"
      ? status.progress < 0.4
        ? "Step 1/2: Stay quiet for 2s to measure room noise..."
        : "Step 2/2: Speak normally for 3s to measure your voice..."
      : null;

  const statusBadgeLabel =
    status.phase === "recording"
      ? "RECORDING"
      : status.phase === "calibrating"
      ? "CALIBRATING"
      : status.phase === "looping"
      ? "LOOPING"
      : status.phase === "calibrated"
      ? "CALIBRATED"
      : "READY";

  const statusBadgeColor =
    status.phase === "recording"
      ? "#f43f5e"
      : status.phase === "calibrating"
      ? DECK_COLORS.yellow
      : status.phase === "looping"
      ? "#60a5fa"
      : status.phase === "calibrated"
      ? DECK_COLORS.ledGreen
      : "#94a3b8";

  return (
    <Paper
      elevation={0}
      data-testid="mic-check-card"
      sx={{
        p: compact ? 1.5 : 2,
        borderRadius: "12px",
        bgcolor: "#122a4d",
        border: "1px solid rgba(147, 197, 253, 0.2)",
        display: "flex",
        flexDirection: "column",
        gap: compact ? 1.1 : 1.5,
        backgroundImage: "none",
      }}
    >
      {/* Header */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <MicRoundedIcon
            sx={{
              fontSize: compact ? 18 : 20,
              color: DECK_COLORS.yellow,
            }}
          />
          <Box>
            <Typography
              variant={compact ? "subtitle2" : "subtitle1"}
              sx={{ color: "#f8fafc", fontWeight: 700, lineHeight: 1.2 }}
            >
              Mic Check &amp; Auto-Calibration
            </Typography>
            {!compact && (
              <Typography variant="caption" sx={{ color: "#94a3b8" }}>
                Record a 5s sample to audition your chain
                {activeGraphId ? ` (${activeGraphId})` : ""} or auto-tune
                dynamics.
              </Typography>
            )}
          </Box>
        </Box>
        <Chip
          size="small"
          label={statusBadgeLabel}
          sx={{
            height: 20,
            fontSize: "0.62rem",
            fontWeight: 800,
            letterSpacing: "0.06em",
            color: statusBadgeColor,
            bgcolor: alpha(statusBadgeColor, 0.14),
            border: `1px solid ${alpha(statusBadgeColor, 0.4)}`,
          }}
        />
      </Box>

      {/* Action Buttons */}
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
        <Button
          size="small"
          variant="contained"
          data-testid="mic-check-record"
          disabled={!isEngineRunning || isActive || busyAction !== null}
          startIcon={<FiberManualRecordRoundedIcon sx={{ fontSize: 15 }} />}
          onClick={() => void sendAction("MIC_CHECK_RECORD")}
          sx={{
            textTransform: "none",
            fontWeight: 700,
            borderRadius: "8px",
            bgcolor: "#f43f5e",
            color: "#ffffff",
            "&:hover": { bgcolor: "#e11d48" },
            "&.Mui-disabled": {
              bgcolor: "rgba(244, 63, 94, 0.16)",
              color: "rgba(203, 213, 225, 0.45)",
            },
          }}
        >
          Record 5s
        </Button>

        <Button
          size="small"
          variant="outlined"
          data-testid="mic-check-loop"
          disabled={
            !isEngineRunning ||
            !status.hasRecording ||
            status.phase === "recording" ||
            status.phase === "calibrating" ||
            status.phase === "looping" ||
            busyAction !== null
          }
          startIcon={<LoopRoundedIcon sx={{ fontSize: 16 }} />}
          onClick={() => void sendAction("MIC_CHECK_LOOP")}
          sx={{
            textTransform: "none",
            fontWeight: 700,
            borderRadius: "8px",
            borderColor: "rgba(96, 165, 250, 0.45)",
            color: "#bfdbfe",
            "&:hover": {
              borderColor: "#60a5fa",
              bgcolor: alpha("#60a5fa", 0.12),
            },
            "&.Mui-disabled": {
              borderColor: "rgba(148, 163, 184, 0.18)",
              color: "rgba(148, 163, 184, 0.4)",
            },
          }}
        >
          Loop Playback
        </Button>

        <Button
          size="small"
          variant="contained"
          data-testid="mic-check-calibrate"
          disabled={!isEngineRunning || isActive || busyAction !== null}
          startIcon={<AutoFixHighRoundedIcon sx={{ fontSize: 16 }} />}
          onClick={() => void sendAction("MIC_CHECK_CALIBRATE")}
          sx={{
            textTransform: "none",
            fontWeight: 700,
            borderRadius: "8px",
            bgcolor: DECK_COLORS.yellow,
            color: "#071122",
            "&:hover": { bgcolor: "#ffea70" },
            "&.Mui-disabled": {
              bgcolor: "rgba(255, 212, 59, 0.16)",
              color: "rgba(203, 213, 225, 0.45)",
            },
          }}
        >
          Auto-Calibrate Mic
        </Button>

        {isActive && (
          <Button
            size="small"
            variant="outlined"
            data-testid="mic-check-stop"
            startIcon={<StopRoundedIcon sx={{ fontSize: 16 }} />}
            onClick={() => void sendAction("MIC_CHECK_STOP")}
            sx={{
              textTransform: "none",
              fontWeight: 700,
              borderRadius: "8px",
              borderColor: alpha("#f43f5e", 0.55),
              color: "#fda4af",
              "&:hover": {
                borderColor: "#f43f5e",
                bgcolor: alpha("#f43f5e", 0.14),
              },
            }}
          >
            Stop
          </Button>
        )}
      </Box>

      {/* Progress / Guided Prompt */}
      {showProgress && (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.6 }}>
          <Typography variant="caption" sx={{ color: "#e2e8f0", fontWeight: 600 }}>
            {calibrationPrompt ??
              `Recording your microphone sample... (${Math.round(progressPct)}%)`}
          </Typography>
          <LinearProgress
            variant="determinate"
            value={progressPct}
            data-testid="mic-check-progress"
            sx={{
              height: 7,
              borderRadius: 999,
              bgcolor: "#071122",
              "& .MuiLinearProgress-bar": {
                borderRadius: 999,
                bgcolor:
                  status.phase === "calibrating"
                    ? DECK_COLORS.yellow
                    : "#f43f5e",
              },
            }}
          />
        </Box>
      )}

      {/* Calibration Metrics & Apply Button */}
      {status.phase === "calibrated" && (
        <Box
          data-testid="mic-check-results"
          sx={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1.25,
            px: 1.5,
            py: 1,
            borderRadius: "8px",
            bgcolor: "#0c1c35",
            border: `1px solid ${alpha(DECK_COLORS.ledGreen, 0.35)}`,
          }}
        >
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
            <Box>
              <Typography
                variant="caption"
                sx={{ color: "#94a3b8", display: "block", fontSize: "0.66rem" }}
              >
                Noise Floor
              </Typography>
              <Typography
                className="font-mono"
                sx={{ color: "#f8fafc", fontWeight: 700, fontSize: "0.78rem" }}
              >
                {formatDb(status.noiseFloorDb)}
              </Typography>
            </Box>
            <Box>
              <Typography
                variant="caption"
                sx={{ color: "#94a3b8", display: "block", fontSize: "0.66rem" }}
              >
                Voice RMS
              </Typography>
              <Typography
                className="font-mono"
                sx={{ color: "#f8fafc", fontWeight: 700, fontSize: "0.78rem" }}
              >
                {formatDb(status.speechRmsDb)}
              </Typography>
            </Box>
            <Box>
              <Typography
                variant="caption"
                sx={{ color: "#94a3b8", display: "block", fontSize: "0.66rem" }}
              >
                Peak dB
              </Typography>
              <Typography
                className="font-mono"
                sx={{ color: "#ffd43b", fontWeight: 700, fontSize: "0.78rem" }}
              >
                {formatDb(status.speechPeakDb)}
              </Typography>
            </Box>
          </Box>

          <Button
            size="small"
            variant="contained"
            data-testid="mic-check-apply"
            onClick={() => onApplyCalibration?.(status)}
            sx={{
              textTransform: "none",
              fontWeight: 800,
              borderRadius: "8px",
              bgcolor: DECK_COLORS.ledGreen,
              color: "#071122",
              "&:hover": { bgcolor: "#16a34a" },
            }}
          >
            Apply Calibration
          </Button>
        </Box>
      )}

      {!isEngineRunning && (
        <Typography variant="caption" sx={{ color: "#94a3b8" }}>
          Start the audio engine to record or auto-calibrate your microphone.
        </Typography>
      )}

      {error && (
        <Alert
          severity="error"
          sx={{
            py: 0.25,
            borderRadius: "8px",
            bgcolor: "rgba(239, 68, 68, 0.14)",
            color: "#fecaca",
            border: "1px solid rgba(248, 113, 113, 0.3)",
          }}
        >
          {error}
        </Alert>
      )}
    </Paper>
  );
};

export default MicCheckCard;
