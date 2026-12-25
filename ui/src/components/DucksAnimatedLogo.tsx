import { Box } from "@mui/material";
import { DECK_COLORS } from "../theme";
import DuckSvg from "./ducksStroke.svg?react";

export type DucksLogoMode = "idle" | "indeterminate" | "determinate" | "ready" | "error";

export interface DucksAnimatedLogoProps {
  size?: number;
  mode?: DucksLogoMode;
  progress?: number;
}

const DucksAnimatedLogo = ({
  size = 112,
  mode = "indeterminate",
  progress = 0,
}: DucksAnimatedLogoProps) => {
  const clamped = Math.max(0, Math.min(100, progress));
  const strokeWidth = 3.5;
  const radius = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);
  const center = size / 2;
  const iconSize = Math.round(size * 0.44);

  const primaryColor =
    mode === "ready"
      ? DECK_COLORS.ledGreen
      : mode === "error"
      ? DECK_COLORS.ledOrange
      : mode === "idle"
      ? "#64748b"
      : DECK_COLORS.yellow;

  const secondaryColor =
    mode === "ready"
      ? "#4ade80"
      : mode === "error"
      ? DECK_COLORS.red
      : mode === "idle"
      ? "#475569"
      : DECK_COLORS.blue;

  const gradId = `ducks-ring-grad-${mode}`;

  return (
    <Box
      data-testid="ducks-animated-logo"
      data-mode={mode}
      sx={{
        position: "relative",
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      {/* Ambient studio halo */}
      <Box
        className={mode === "indeterminate" ? "ducks-logo-glow" : undefined}
        sx={{
          position: "absolute",
          inset: 6,
          borderRadius: "50%",
          background:
            mode === "ready"
              ? "radial-gradient(circle, rgba(0,230,57,0.22) 0%, rgba(0,230,57,0) 70%)"
              : mode === "error"
              ? "radial-gradient(circle, rgba(255,123,0,0.22) 0%, rgba(255,123,0,0) 70%)"
              : mode === "idle"
              ? "radial-gradient(circle, rgba(100,116,139,0.14) 0%, rgba(15,23,42,0) 70%)"
              : "radial-gradient(circle, rgba(255,212,59,0.2) 0%, rgba(41,121,255,0.12) 45%, rgba(0,0,0,0) 72%)",
          pointerEvents: "none",
        }}
      />

      {/* Orbital progress ring */}
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        style={{ position: "absolute", inset: 0 }}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={secondaryColor} />
            <stop offset="100%" stopColor={primaryColor} />
          </linearGradient>
        </defs>

        {/* Recessed rack track */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="rgba(148, 163, 184, 0.14)"
          strokeWidth={strokeWidth}
        />

        {mode === "indeterminate" && (
          <circle
            className="ducks-orbit-spinner"
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${circumference * 0.28} ${circumference * 0.72}`}
          />
        )}

        {mode === "determinate" && (
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${center} ${center})`}
            style={{
              transition: "stroke-dashoffset 220ms cubic-bezier(0.2, 0, 0, 1)",
            }}
          />
        )}

        {(mode === "ready" || mode === "error" || mode === "idle") && (
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={primaryColor}
            strokeWidth={strokeWidth}
            opacity={mode === "ready" ? 0.95 : mode === "idle" ? 0.45 : 0.75}
            style={{ transition: "stroke 260ms ease, opacity 260ms ease" }}
          />
        )}
      </svg>

      {/* Center Ducks mark */}
      <Box
        sx={{
          width: iconSize,
          height: iconSize,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          "& svg": {
            width: "100%",
            height: "100%",
            overflow: "visible",
            filter:
              mode === "ready"
                ? "drop-shadow(0 0 10px rgba(0, 230, 57, 0.65))"
                : mode === "error"
                ? "drop-shadow(0 0 10px rgba(255, 123, 0, 0.55))"
                : mode === "idle"
                ? "none"
                : "drop-shadow(0 0 12px rgba(255, 212, 59, 0.6))",
            transition: "filter 260ms ease",
          },
          "& .duck": {
            stroke:
              mode === "ready"
                ? DECK_COLORS.ledGreen
                : mode === "error"
                ? DECK_COLORS.ledOrange
                : mode === "idle"
                ? "#64748b"
                : DECK_COLORS.yellowLight,
            transition: "stroke 260ms ease",
          },
          "& .duck-body, & .duck-wing": {
            strokeWidth: "28px",
          },
          "& .duck-eye": {
            fill:
              mode === "ready"
                ? DECK_COLORS.ledGreen
                : mode === "error"
                ? DECK_COLORS.ledOrange
                : mode === "idle"
                ? "#64748b"
                : DECK_COLORS.yellowLight,
            strokeWidth: "0",
          },
        }}
      >
        <DuckSvg />
      </Box>
    </Box>
  );
};

export default DucksAnimatedLogo;
