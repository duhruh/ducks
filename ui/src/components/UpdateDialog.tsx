import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { DECK_COLORS } from "../theme";
import type { UpdateStatus } from "../types/ducksApi";
import DucksAnimatedLogo, { type DucksLogoMode } from "./DucksAnimatedLogo";

export interface UpdateDialogProps {
  open: boolean;
  status: UpdateStatus;
  onClose: () => void;
  onDownload: () => void;
  onApply: () => void;
  onCheckAgain: () => void;
}

function getDialogTitle(phase: UpdateStatus["phase"]): string {
  switch (phase) {
    case "checking":
      return "Checking for Updates";
    case "available":
      return "Update Available";
    case "downloading":
      return "Downloading Update";
    case "ready":
      return "Update Ready";
    case "installing":
      return "Installing Update";
    case "up-to-date":
      return "You're Up to Date";
    case "error":
      return "Update Error";
    default:
      return "Ducks Updates";
  }
}

function getLogoMode(phase: UpdateStatus["phase"]): DucksLogoMode {
  if (phase === "downloading") return "determinate";
  if (phase === "ready" || phase === "up-to-date") return "ready";
  if (phase === "error") return "error";
  return "indeterminate";
}

const UpdateDialog = ({
  open,
  status,
  onClose,
  onDownload,
  onApply,
  onCheckAgain,
}: UpdateDialogProps) => {
  const progress = Math.max(0, Math.min(100, Math.round(status.progress ?? 0)));
  const isPatching =
    status.phase === "downloading" && /patch|verif/i.test(status.message || "");
  const canClose = status.phase !== "installing";

  const versionBadge =
    status.targetVersion &&
    status.currentVersion &&
    status.targetVersion !== status.currentVersion
      ? `v${status.currentVersion} → v${status.targetVersion}`
      : status.currentVersion
      ? `v${status.currentVersion}`
      : "Ducks";

  return (
    <Dialog
      open={open}
      onClose={canClose ? onClose : undefined}
      maxWidth="xs"
      fullWidth
      data-testid="update-dialog"
      slotProps={{
        backdrop: {
          sx: {
            backgroundColor: "rgba(5, 8, 13, 0.72)",
            backdropFilter: "blur(6px)",
          },
        },
      }}
      PaperProps={{
        sx: {
          borderRadius: "18px",
          overflow: "hidden",
          background:
            "linear-gradient(165deg, rgba(29, 63, 115, 0.98) 0%, rgba(16, 37, 68, 0.99) 100%)",
          border: `1px solid ${DECK_COLORS.borderStrong}`,
          boxShadow: "0 24px 60px rgba(0, 0, 0, 0.65)",
          backgroundImage: "none",
        },
      }}
    >
      <DialogTitle
        sx={{
          fontWeight: 800,
          fontSize: "1.1rem",
          textAlign: "center",
          pb: 0.5,
          pt: 2.75,
          color: DECK_COLORS.textPrimary,
        }}
      >
        {getDialogTitle(status.phase)}
      </DialogTitle>

      <DialogContent
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 2,
          pt: 1.5,
          pb: 1.5,
        }}
      >
        <DucksAnimatedLogo
          size={104}
          mode={getLogoMode(status.phase)}
          progress={progress}
        />

        <Chip
          size="small"
          label={status.isSimulated ? `${versionBadge} · preview` : versionBadge}
          className="font-mono"
          sx={{
            fontSize: "0.75rem",
            fontWeight: 700,
            bgcolor: DECK_COLORS.oled,
            color:
              status.phase === "ready" || status.phase === "up-to-date"
                ? DECK_COLORS.ledGreen
                : DECK_COLORS.yellow,
            border: `1px solid ${
              status.phase === "ready" || status.phase === "up-to-date"
                ? alpha(DECK_COLORS.ledGreen, 0.35)
                : alpha(DECK_COLORS.yellow, 0.35)
            }`,
          }}
        />

        <Typography
          variant="body2"
          sx={{
            color: DECK_COLORS.textSecondary,
            textAlign: "center",
            lineHeight: 1.5,
            px: 1,
          }}
        >
          {status.phase === "available"
            ? "A new version of Ducks is ready to download. Your plugins, graphs, and audio config stay untouched."
            : status.phase === "ready"
            ? "Update downloaded and verified. Restart now to swap atomically, or let Ducks apply it automatically when you quit."
            : status.phase === "installing"
            ? "Closing the audio engine and applying the update. Ducks will relaunch automatically."
            : status.message || "Checking for the latest Ducks release..."}
        </Typography>

        {status.phase === "downloading" && (
          <Box sx={{ width: "100%", px: 1 }}>
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                mb: 0.75,
              }}
            >
              <Typography
                variant="caption"
                sx={{ color: DECK_COLORS.textSecondary, fontWeight: 600 }}
              >
                {isPatching ? "Patching & verifying..." : "Downloading package..."}
              </Typography>
              <Typography
                variant="caption"
                className="font-mono"
                sx={{ color: DECK_COLORS.yellow, fontWeight: 700 }}
              >
                {progress}%
              </Typography>
            </Box>
            <LinearProgress
              variant="determinate"
              value={progress}
              sx={{
                height: 6,
                borderRadius: 99,
                bgcolor: "rgba(148, 163, 184, 0.16)",
                "& .MuiLinearProgress-bar": {
                  borderRadius: 99,
                  background: `linear-gradient(90deg, ${DECK_COLORS.blue} 0%, ${DECK_COLORS.yellow} 100%)`,
                },
              }}
            />
          </Box>
        )}

        {status.phase === "error" && status.error && (
          <Alert
            severity="warning"
            sx={{
              width: "100%",
              bgcolor: alpha(DECK_COLORS.ledOrange, 0.1),
              borderColor: alpha(DECK_COLORS.ledOrange, 0.35),
              color: "#fed7aa",
              fontSize: "0.78rem",
            }}
          >
            {status.error}
          </Alert>
        )}
      </DialogContent>

      <DialogActions
        sx={{
          px: 3,
          pb: 2.75,
          pt: 1,
          justifyContent: "center",
          gap: 1.25,
        }}
      >
        {status.phase === "downloading" ? (
          <Button onClick={onClose} variant="outlined">
            Hide in Background
          </Button>
        ) : status.phase === "ready" ? (
          <>
            <Button onClick={onClose} variant="outlined">
              Apply on Quit
            </Button>
            <Button
              onClick={onApply}
              variant="contained"
              data-testid="update-apply-button"
              sx={{
                bgcolor: DECK_COLORS.ledGreen,
                color: "#05080d",
                fontWeight: 800,
                "&:hover": { bgcolor: "#16a34a" },
              }}
            >
              Restart &amp; Install
            </Button>
          </>
        ) : status.phase === "installing" ? null : status.phase === "available" ? (
          <>
            <Button onClick={onClose} variant="outlined">
              Later
            </Button>
            <Button
              onClick={onDownload}
              variant="contained"
              data-testid="update-download-button"
              sx={{
                bgcolor: DECK_COLORS.yellow,
                color: DECK_COLORS.shell,
                fontWeight: 800,
                "&:hover": { bgcolor: DECK_COLORS.yellowLight },
              }}
            >
              Download Update
            </Button>
          </>
        ) : status.phase === "error" ? (
          <>
            <Button onClick={onClose} variant="outlined">
              Close
            </Button>
            <Button onClick={onCheckAgain} variant="contained">
              Retry
            </Button>
          </>
        ) : status.phase === "checking" ? (
          <Button onClick={onClose} variant="outlined">
            Hide
          </Button>
        ) : (
          <>
            <Button onClick={onClose} variant="outlined">
              Close
            </Button>
            <Button onClick={onCheckAgain} variant="contained">
              Check Again
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
};

export default UpdateDialog;
