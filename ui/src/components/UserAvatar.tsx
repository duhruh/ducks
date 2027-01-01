import { Avatar, Box } from "@mui/material";
import { useState } from "react";
import {
  findAvatarPresetByUrl,
  validateAvatarUrl,
  type AvatarPresetId,
} from "../data/avatarPresets";
import { DECK_COLORS } from "../theme";

export interface UserAvatarProps {
  photoURL?: string;
  initials: string;
  size?: number;
  borderRadius?: string;
  border?: string;
  boxShadow?: string;
  onImageError?: () => void;
  onImageLoad?: () => void;
  testId?: string;
}

const DUCK_BODY_PATH =
  "m326.93 119.53c8 2.15 12.34 8.65 16.92 14.56 13.86 17.9 20.31 38.55 22.7 60.93a144.06 144.06 0 0 1-13.74 79.46c-12.51 25.89-32.3 45.09-57.36 59.1-22.36 12.5-46.56 19.57-71.54 23.81a334.59 334.59 0 0 1-74 4c-19.92-1.06-39.95-2.25-59-9.3-30-11.12-54-29.36-68.4-58.57a100 100 0 0 1-10.17-44.52c-0.08-34.72 13.36-63.12 39.12-86 3.11-2.76 6.61-5.07 10-7.53 7.85-5.73 7.46-12-1-17-9.88-5.74-19.85-11.36-29.46-17.47-8.26-5.28-15.45-12-20.42-20.5-3.51-6-6.11-12.57-4.64-19.93 2.66-13.37 10.55-14.38 21-14.41 4.16 0 8.32 1 12.5 1.39 10.26 0.93 19.24-1.73 25.44-14 8.8-17.46 21.21-31.3 39.12-39.45 30.74-14 60-10.93 86.9 9.52 20.77 15.8 30.69 37.83 31.32 63.42 0.48 19.63-6 37.64-18.75 53-1.67 2-3.25 4.08-5 6-6.64 7.2-2.15 14.61 5 16 6 1.17 11.95 2.84 18 3.38a204.59 204.59 0 0 0 27 1c14.78-0.64 29.3-3.34 42.46-10.46 11-5.94 19.3-14.88 26.14-25.35 2.62-4 6.24-7.39 9.41-11.06";
const DUCK_WING_PATH =
  "m316.54 218.1c-16.34 18.75-33.89 36.25-53.67 51.32-19.07 14.53-39.94 26-63.48 31.41-9.6362 2.3603-19.529 3.5092-29.45 3.42-17.4-0.45-34.26-4.07-50.07-12.13-9.29-4.73-18.5-9.45-27-15.5";
const DUCK_EYE_PATH =
  "m107.93 102c9.39-0.28 17.71-8.41 17.44-17.5a18 18 0 0 0-17.43-17.18c-8.94-0.32-17.41 8.43-17.56 16.68-0.19 9.9 6.73 17.39 17.05 18";

function renderPresetIcon(presetId: AvatarPresetId, accent: string) {
  switch (presetId) {
    case "classic-duck":
    case "gold-duck":
    case "neon-duck":
      return (
        <svg
          viewBox="0 0 128 128"
          width="100%"
          height="100%"
          aria-hidden="true"
        >
          <g
            transform="translate(22 22) scale(0.228)"
            fill="none"
            stroke={accent}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={DUCK_BODY_PATH} strokeWidth="28" />
            <path d={DUCK_WING_PATH} strokeWidth="28" />
            <path d={DUCK_EYE_PATH} fill={accent} stroke="none" />
          </g>
        </svg>
      );
    case "studio-mic":
      return (
        <svg
          viewBox="0 0 128 128"
          width="100%"
          height="100%"
          aria-hidden="true"
        >
          <g
            fill="none"
            stroke={accent}
            strokeWidth="7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="48"
              y="24"
              width="32"
              height="48"
              rx="16"
              fill="rgba(224,242,254,0.16)"
            />
            <line x1="56" y1="38" x2="72" y2="38" />
            <line x1="56" y1="50" x2="72" y2="50" />
            <path d="M36 60a28 28 0 0 0 56 0" />
            <line x1="64" y1="88" x2="64" y2="104" />
            <line x1="46" y1="104" x2="82" y2="104" />
          </g>
        </svg>
      );
    case "mixer-faders":
      return (
        <svg
          viewBox="0 0 128 128"
          width="100%"
          height="100%"
          aria-hidden="true"
        >
          <g strokeLinecap="round">
            <line x1="36" y1="28" x2="36" y2="100" stroke="#475569" strokeWidth="6" />
            <line x1="64" y1="28" x2="64" y2="100" stroke="#475569" strokeWidth="6" />
            <line x1="92" y1="28" x2="92" y2="100" stroke="#475569" strokeWidth="6" />
            <rect x="26" y="42" width="20" height="14" rx="4" fill="#22c55e" />
            <rect x="54" y="72" width="20" height="14" rx="4" fill="#38bdf8" />
            <rect x="82" y="54" width="20" height="14" rx="4" fill="#ffd43b" />
          </g>
        </svg>
      );
    case "headphones":
      return (
        <svg
          viewBox="0 0 128 128"
          width="100%"
          height="100%"
          aria-hidden="true"
        >
          <g
            fill="none"
            stroke={accent}
            strokeWidth="7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M30 74V62a34 34 0 0 1 68 0v12" />
            <rect x="24" y="68" width="18" height="32" rx="8" fill="#a5b4fc" />
            <rect x="86" y="68" width="18" height="32" rx="8" fill="#a5b4fc" />
          </g>
        </svg>
      );
    case "waveform":
      return (
        <svg
          viewBox="0 0 128 128"
          width="100%"
          height="100%"
          aria-hidden="true"
        >
          <g stroke={accent} strokeWidth="8" strokeLinecap="round">
            <line x1="26" y1="54" x2="26" y2="74" />
            <line x1="45" y1="36" x2="45" y2="92" />
            <line x1="64" y1="24" x2="64" y2="104" />
            <line x1="83" y1="40" x2="83" y2="88" />
            <line x1="102" y1="52" x2="102" y2="76" />
          </g>
        </svg>
      );
    case "vinyl":
      return (
        <svg
          viewBox="0 0 128 128"
          width="100%"
          height="100%"
          aria-hidden="true"
        >
          <circle
            cx="64"
            cy="64"
            r="40"
            fill="#0f172a"
            stroke={accent}
            strokeWidth="4"
          />
          <circle
            cx="64"
            cy="64"
            r="30"
            fill="none"
            stroke="rgba(248,250,252,0.22)"
            strokeWidth="2"
          />
          <circle
            cx="64"
            cy="64"
            r="22"
            fill="none"
            stroke="rgba(248,250,252,0.18)"
            strokeWidth="2"
          />
          <circle cx="64" cy="64" r="14" fill={accent} />
          <circle cx="64" cy="64" r="5" fill="#0f172a" />
        </svg>
      );
  }
}

const UserAvatar = ({
  photoURL,
  initials,
  size = 40,
  borderRadius,
  border,
  boxShadow,
  onImageError,
  onImageLoad,
  testId,
}: UserAvatarProps) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const trimmedUrl = (photoURL ?? "").trim();
  const radius = borderRadius ?? `${Math.round(size * 0.26)}px`;
  const fontSize = `${Math.max(0.62, size * 0.022)}rem`;

  const preset = findAvatarPresetByUrl(trimmedUrl);
  if (preset) {
    return (
      <Box
        data-testid={testId}
        data-avatar-preset={preset.id}
        role="img"
        aria-label={preset.label}
        sx={{
          width: size,
          height: size,
          borderRadius: radius,
          overflow: "hidden",
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: preset.bgGradient,
          border: border ?? "1px solid rgba(148, 163, 184, 0.35)",
          boxShadow,
        }}
      >
        {renderPresetIcon(preset.id, preset.accent)}
      </Box>
    );
  }

  const validation = validateAvatarUrl(trimmedUrl);
  const canRenderImage =
    trimmedUrl.length > 0 && validation.valid && failedUrl !== trimmedUrl;

  if (canRenderImage) {
    return (
      <Avatar
        data-testid={testId}
        src={validation.normalized}
        alt={initials}
        imgProps={{
          referrerPolicy: "no-referrer",
          onError: () => {
            setFailedUrl(trimmedUrl);
            onImageError?.();
          },
          onLoad: () => {
            if (failedUrl === trimmedUrl) {
              setFailedUrl(null);
            }
            onImageLoad?.();
          },
        }}
        sx={{
          width: size,
          height: size,
          borderRadius: radius,
          fontSize,
          fontWeight: 800,
          flexShrink: 0,
          background: `linear-gradient(135deg, ${DECK_COLORS.blue} 0%, ${DECK_COLORS.blueDark} 100%)`,
          color: "#ffffff",
          border,
          boxShadow,
        }}
      >
        {initials}
      </Avatar>
    );
  }

  return (
    <Avatar
      data-testid={testId}
      sx={{
        width: size,
        height: size,
        borderRadius: radius,
        fontSize,
        fontWeight: 800,
        flexShrink: 0,
        background: `linear-gradient(135deg, ${DECK_COLORS.blue} 0%, ${DECK_COLORS.blueDark} 100%)`,
        color: "#ffffff",
        border,
        boxShadow,
      }}
    >
      {initials}
    </Avatar>
  );
};

export default UserAvatar;
