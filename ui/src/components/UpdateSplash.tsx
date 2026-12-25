import { Box, Typography } from "@mui/material";
import { useEffect, useLayoutEffect, useState } from "react";
import { DECK_COLORS } from "../theme";
import type { UpdateStatus } from "../types/ducksApi";
import DucksAnimatedLogo, { type DucksLogoMode } from "./DucksAnimatedLogo";

const DUCKS_TIPS = [
  "Wire VST3 plugins into live DSP graphs",
  "Trigger soundboard hits anywhere with global hotkeys",
  "Monitor live FFT spectrum output with zero jitter",
  "Delta updates swap cleanly — your plugins & config stay safe",
];

function getLogoMode(status: UpdateStatus): DucksLogoMode {
  if (status.phase === "downloading") return "determinate";
  if (status.phase === "ready" || status.phase === "up-to-date") return "ready";
  if (status.phase === "error") return "error";
  return "indeterminate";
}

function getHeadline(status: UpdateStatus): string {
  switch (status.phase) {
    case "checking":
      return status.message || "Loading Ducks...";
    case "available":
      return status.targetVersion
        ? `Found Ducks v${status.targetVersion}`
        : "Update available";
    case "downloading":
      return (
        status.message ||
        (status.targetVersion
          ? `Downloading Ducks v${status.targetVersion}...`
          : "Downloading update...")
      );
    case "ready":
      return "Update ready — preparing restart...";
    case "installing":
      return status.message || "Applying update & restarting...";
    case "up-to-date":
      return status.message || "Opening your rack...";
    case "error":
      return status.message || "Offline — opening your rack...";
    default:
      return "Loading Ducks...";
  }
}

const UpdateSplash = () => {
  const [status, setStatus] = useState<UpdateStatus>({
    phase: "idle",
    currentVersion: "",
    message: "Loading Ducks...",
  });
  const [tipIndex, setTipIndex] = useState(0);

  useLayoutEffect(() => {
    document.documentElement.classList.add("ducks-splash-mode");
    document.body.classList.add("ducks-splash-mode");
    return () => {
      document.documentElement.classList.remove("ducks-splash-mode");
      document.body.classList.remove("ducks-splash-mode");
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    const updater = window.ducksApi?.updater;

    if (updater?.getVersion) {
      updater
        .getVersion()
        .then((v) => {
          if (mounted && v) {
            setStatus((prev) =>
              prev.currentVersion ? prev : { ...prev, currentVersion: v }
            );
          }
        })
        .catch(() => {});
    }

    if (updater?.getStatus) {
      updater
        .getStatus()
        .then((initial) => {
          if (mounted && initial) {
            setStatus(initial);
          }
        })
        .catch(() => {});
    }

    const unsubscribe = updater?.onStatus?.((next) => {
      if (mounted && next) {
        setStatus(next);
      }
    });

    return () => {
      mounted = false;
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTipIndex((i) => (i + 1) % DUCKS_TIPS.length);
    }, 3000);
    return () => window.clearInterval(timer);
  }, []);

  const logoMode = getLogoMode(status);
  const headline = getHeadline(status);
  const progress = Math.max(0, Math.min(100, Math.round(status.progress ?? 0)));
  const isDeterminate = status.phase === "downloading";
  const isComplete = status.phase === "ready" || status.phase === "up-to-date";

  const pillText =
    status.phase === "installing" &&
    status.currentVersion &&
    status.targetVersion &&
    status.targetVersion !== status.currentVersion
      ? `v${status.currentVersion} → v${status.targetVersion}`
      : status.currentVersion
      ? `v${status.currentVersion}`
      : "ducks";

  return (
    <Box
      data-testid="update-splash"
      sx={{
        width: "100vw",
        height: "100vh",
        p: "24px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "transparent",
        ["WebkitAppRegion" as string]: "drag",
        boxSizing: "border-box",
      }}
    >
      <Box
        sx={{
          width: "100%",
          height: "100%",
          borderRadius: "24px",
          background:
            "linear-gradient(165deg, rgba(29, 63, 115, 0.97) 0%, rgba(16, 37, 68, 0.99) 100%)",
          border: `1px solid ${DECK_COLORS.borderStrong}`,
          boxShadow: "0 10px 24px rgba(0, 0, 0, 0.48)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
          p: "22px 24px 20px",
          overflow: "hidden",
          position: "relative",
        }}
      >
        {/* Top subtle rack accent line */}
        <Box
          sx={{
            position: "absolute",
            top: 0,
            left: 24,
            right: 24,
            height: 2,
            borderRadius: 99,
            background:
              "linear-gradient(90deg, transparent 0%, rgba(41,121,255,0.7) 35%, rgba(255,212,59,0.8) 65%, transparent 100%)",
          }}
        />

        {/* Version pill */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.75,
            px: 1.25,
            py: 0.35,
            borderRadius: "999px",
            backgroundColor: "rgba(5, 8, 13, 0.7)",
            border: `1px solid ${DECK_COLORS.border}`,
          }}
        >
          <Box
            sx={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              backgroundColor:
                status.phase === "error"
                  ? DECK_COLORS.ledOrange
                  : isComplete
                  ? DECK_COLORS.ledGreen
                  : DECK_COLORS.yellow,
              boxShadow:
                status.phase === "error"
                  ? `0 0 8px ${DECK_COLORS.ledOrange}`
                  : isComplete
                  ? `0 0 8px ${DECK_COLORS.ledGreen}`
                  : `0 0 8px ${DECK_COLORS.yellow}`,
            }}
          />
          <Typography
            component="span"
            className="font-mono"
            sx={{
              fontSize: "11px",
              fontWeight: 600,
              color: DECK_COLORS.textSecondary,
              letterSpacing: "0.04em",
            }}
          >
            {pillText}
            {status.isSimulated ? " · preview" : ""}
          </Typography>
        </Box>

        {/* Animated Ducks logo & wordmark */}
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 1.5,
          }}
        >
          <DucksAnimatedLogo size={116} mode={logoMode} progress={progress} />
          <Typography
            component="h1"
            sx={{
              fontSize: "22px",
              fontWeight: 800,
              letterSpacing: "0.18em",
              lineHeight: 1.1,
              background:
                "linear-gradient(135deg, #f8fafc 0%, #ffd43b 65%, #60a5fa 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              pl: "0.18em",
            }}
          >
            DUCKS
          </Typography>
        </Box>

        {/* Status headline, LED bar, and rotating tip */}
        <Box
          sx={{
            width: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 1.25,
          }}
        >
          <Box
            sx={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: isDeterminate ? "space-between" : "center",
              gap: 1,
              minHeight: 20,
            }}
          >
            <Typography
              key={headline}
              className="ducks-fade-up"
              sx={{
                fontSize: "13px",
                fontWeight: 600,
                color: DECK_COLORS.textPrimary,
                textAlign: isDeterminate ? "left" : "center",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {headline}
            </Typography>
            {isDeterminate && (
              <Typography
                component="span"
                data-testid="splash-progress-percent"
                className="font-mono"
                sx={{
                  fontSize: "11.5px",
                  fontWeight: 700,
                  color: DECK_COLORS.yellow,
                  flexShrink: 0,
                }}
              >
                {progress}%
              </Typography>
            )}
          </Box>

          {/* 4px LED progress track */}
          <Box
            sx={{
              width: "100%",
              height: 4,
              borderRadius: 99,
              backgroundColor: "rgba(148, 163, 184, 0.16)",
              overflow: "hidden",
              position: "relative",
            }}
          >
            {isDeterminate ? (
              <Box
                sx={{
                  height: "100%",
                  width: `${progress}%`,
                  borderRadius: 99,
                  background: `linear-gradient(90deg, ${DECK_COLORS.blue} 0%, ${DECK_COLORS.yellow} 100%)`,
                  transition: "width 200ms cubic-bezier(0.2, 0, 0, 1)",
                }}
              />
            ) : isComplete ? (
              <Box
                sx={{
                  height: "100%",
                  width: "100%",
                  borderRadius: 99,
                  backgroundColor: DECK_COLORS.ledGreen,
                  transition: "background-color 250ms ease",
                }}
              />
            ) : status.phase === "error" ? (
              <Box
                sx={{
                  height: "100%",
                  width: "100%",
                  borderRadius: 99,
                  backgroundColor: DECK_COLORS.ledOrange,
                  opacity: 0.7,
                }}
              />
            ) : (
              <Box
                className="ducks-splash-shimmer"
                data-testid="splash-progress-indeterminate"
                sx={{
                  height: "100%",
                  width: "40%",
                  borderRadius: 99,
                  background: `linear-gradient(90deg, transparent 0%, ${DECK_COLORS.blue} 50%, ${DECK_COLORS.yellow} 100%)`,
                }}
              />
            )}
          </Box>

          <Typography
            key={tipIndex}
            className="ducks-fade-up"
            sx={{
              fontSize: "11px",
              color: DECK_COLORS.textSecondary,
              opacity: 0.85,
              textAlign: "center",
              lineHeight: 1.35,
              minHeight: 16,
            }}
          >
            {DUCKS_TIPS[tipIndex % DUCKS_TIPS.length]}
          </Typography>
        </Box>
      </Box>
    </Box>
  );
};

export default UpdateSplash;
