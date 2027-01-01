import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import DesktopWindowsRoundedIcon from "@mui/icons-material/DesktopWindowsRounded";
import HeadphonesRoundedIcon from "@mui/icons-material/HeadphonesRounded";
import LibraryMusicRoundedIcon from "@mui/icons-material/LibraryMusicRounded";
import MicRoundedIcon from "@mui/icons-material/MicRounded";
import RecordVoiceOverRoundedIcon from "@mui/icons-material/RecordVoiceOverRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import { Box, Chip, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import type { ReactNode } from "react";
import type { SetupTopology } from "../core/audioRouting";
import { DECK_COLORS } from "../theme";

export interface SignalFlowDiagramProps {
  topology: SetupTopology;
  compact?: boolean;
  micName?: string;
  headphonesName?: string;
  desktopCablePlaybackName?: string;
  desktopCableRecordingName?: string;
  micCablePlaybackName?: string;
  micCableRecordingName?: string;
  includeSoundboard?: boolean;
  voicemeeterRecordingName?: string;
}

type NodeTone = "blue" | "gold" | "green" | "amber" | "slate";

const TONE_MAP: Record<NodeTone, { bg: string; border: string; text: string }> = {
  blue: {
    bg: "rgba(41, 121, 255, 0.14)",
    border: "rgba(96, 165, 250, 0.42)",
    text: "#dbeafe",
  },
  gold: {
    bg: alpha(DECK_COLORS.yellow, 0.14),
    border: alpha(DECK_COLORS.yellow, 0.48),
    text: "#fef3c7",
  },
  green: {
    bg: "rgba(34, 197, 94, 0.14)",
    border: "rgba(74, 222, 128, 0.45)",
    text: "#dcfce7",
  },
  amber: {
    bg: "rgba(245, 158, 11, 0.16)",
    border: "rgba(251, 191, 36, 0.55)",
    text: "#fde68a",
  },
  slate: {
    bg: "rgba(15, 23, 42, 0.72)",
    border: "rgba(148, 163, 184, 0.28)",
    text: "#cbd5e1",
  },
};

function shortLabel(value: string | undefined, fallback: string, max = 26): string {
  const clean = (value ?? "").trim();
  if (!clean) return fallback;
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

const DiagramNode = ({
  icon,
  title,
  subtitle,
  tone = "blue",
  compact = false,
}: {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  tone?: NodeTone;
  compact?: boolean;
}) => {
  const palette = TONE_MAP[tone];
  return (
    <Box
      sx={{
        px: compact ? 0.85 : 1.25,
        py: compact ? 0.45 : 0.75,
        borderRadius: compact ? "7px" : "9px",
        bgcolor: palette.bg,
        border: `1px solid ${palette.border}`,
        display: "inline-flex",
        alignItems: "center",
        gap: compact ? 0.5 : 0.75,
        minWidth: 0,
        maxWidth: compact ? 150 : 210,
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          color: palette.text,
          flexShrink: 0,
          "& svg": { fontSize: compact ? 13 : 16 },
        }}
      >
        {icon}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography
          noWrap
          sx={{
            fontSize: compact ? "0.64rem" : "0.72rem",
            fontWeight: 800,
            color: "#f8fafc",
            lineHeight: 1.2,
          }}
        >
          {title}
        </Typography>
        {!compact && subtitle && (
          <Typography
            noWrap
            sx={{
              fontSize: "0.63rem",
              color: palette.text,
              opacity: 0.9,
              lineHeight: 1.2,
            }}
          >
            {subtitle}
          </Typography>
        )}
      </Box>
    </Box>
  );
};

const FlowArrow = ({ compact = false }: { compact?: boolean }) => (
  <ArrowForwardRoundedIcon
    sx={{
      fontSize: compact ? 13 : 16,
      color: "rgba(148, 163, 184, 0.7)",
      flexShrink: 0,
    }}
  />
);

const FlowRow = ({
  children,
  compact = false,
}: {
  children: ReactNode;
  compact?: boolean;
}) => (
  <Box
    sx={{
      display: "flex",
      alignItems: "center",
      flexWrap: "wrap",
      gap: compact ? 0.4 : 0.65,
    }}
  >
    {children}
  </Box>
);

const SignalFlowDiagram = ({
  topology,
  compact = false,
  micName,
  headphonesName,
  desktopCablePlaybackName,
  desktopCableRecordingName,
  micCablePlaybackName,
  micCableRecordingName,
  includeSoundboard = true,
  voicemeeterRecordingName,
}: SignalFlowDiagramProps) => {
  return (
    <Box
      data-testid={`signal-flow-${topology}`}
      sx={{
        p: compact ? 1 : 1.5,
        borderRadius: compact ? "9px" : "11px",
        bgcolor: "#071122",
        border: "1px solid rgba(147, 197, 253, 0.16)",
        display: "flex",
        flexDirection: "column",
        gap: compact ? 0.55 : 0.85,
      }}
    >
      {topology === "patchbay-voicemeeter" && (
        <>
          <FlowRow compact={compact}>
            <DiagramNode
              compact={compact}
              icon={<MicRoundedIcon />}
              title={compact ? "Mic" : "Your Mic"}
              subtitle="Into Voicemeeter"
              tone="blue"
            />
            <FlowArrow compact={compact} />
            <DiagramNode
              compact={compact}
              icon={<TuneRoundedIcon />}
              title={compact ? "Voicemeeter" : "Voicemeeter Strip 1"}
              subtitle="Patch Insert (Pre-FX)"
              tone="slate"
            />
            <FlowArrow compact={compact} />
            <DiagramNode
              compact={compact}
              icon={<TuneRoundedIcon />}
              title={compact ? "Ducks FX" : "Ducks Patchbay FX"}
              subtitle="Insert ASIO"
              tone="gold"
            />
            <FlowArrow compact={compact} />
            <DiagramNode
              compact={compact}
              icon={<RecordVoiceOverRoundedIcon />}
              title={compact ? "Out B1" : shortLabel(voicemeeterRecordingName, "Voicemeeter Out B1")}
              subtitle="Discord / OBS Mic"
              tone="green"
            />
          </FlowRow>
          {!compact && (
            <Typography variant="caption" sx={{ color: "#94a3b8", fontSize: "0.68rem" }}>
              Studio Mixer stays off. Ducks sits inline on Voicemeeter&apos;s Pre-FX Insert.
            </Typography>
          )}
        </>
      )}

      {topology === "patchbay-direct" && (
        <>
          <FlowRow compact={compact}>
            <DiagramNode
              compact={compact}
              icon={<MicRoundedIcon />}
              title={compact ? "Mic" : shortLabel(micName, "Choose Your Mic")}
              subtitle="Input Device"
              tone={micName ? "blue" : "amber"}
            />
            <FlowArrow compact={compact} />
            <DiagramNode
              compact={compact}
              icon={<TuneRoundedIcon />}
              title={compact ? "Ducks FX" : "Ducks Patchbay FX"}
              subtitle="Standalone Rack"
              tone="gold"
            />
            <FlowArrow compact={compact} />
            <DiagramNode
              compact={compact}
              icon={<RecordVoiceOverRoundedIcon />}
              title={compact ? "Output" : shortLabel(micCablePlaybackName, "Choose Output")}
              subtitle={
                micCableRecordingName
                  ? `Apps hear ${shortLabel(micCableRecordingName, "", 20)}`
                  : "Output Device"
              }
              tone={micCablePlaybackName ? "green" : "amber"}
            />
          </FlowRow>
          {!compact && (
            <Typography variant="caption" sx={{ color: "#94a3b8", fontSize: "0.68rem" }}>
              Studio Mixer stays off. Audio flows straight through your Patchbay FX chain.
            </Typography>
          )}
        </>
      )}

      {topology === "mixer-voice-soundboard" && (
        <>
          <FlowRow compact={compact}>
            <DiagramNode
              compact={compact}
              icon={<MicRoundedIcon />}
              title={compact ? "Mic" : shortLabel(micName, "Choose Your Mic")}
              subtitle="Mic Strip + FX"
              tone={micName ? "blue" : "amber"}
            />
            {includeSoundboard && (
              <>
                <Typography sx={{ color: "#64748b", fontSize: "0.7rem", fontWeight: 700 }}>
                  +
                </Typography>
                <DiagramNode
                  compact={compact}
                  icon={<LibraryMusicRoundedIcon />}
                  title="Soundboard"
                  subtitle="A1 + B1"
                  tone="blue"
                />
              </>
            )}
            <FlowArrow compact={compact} />
            <DiagramNode
              compact={compact}
              icon={<TuneRoundedIcon />}
              title={compact ? "Mixer" : "Ducks Studio Mixer"}
              subtitle="A1 / B1 / B2"
              tone="gold"
            />
            <FlowArrow compact={compact} />
            <DiagramNode
              compact={compact}
              icon={<RecordVoiceOverRoundedIcon />}
              title={
                compact
                  ? "B1 Mic Out"
                  : shortLabel(micCablePlaybackName, "No Virtual Cable (Preview)")
              }
              subtitle={
                micCableRecordingName
                  ? `Discord: ${shortLabel(micCableRecordingName, "", 20)}`
                  : "Local monitoring only"
              }
              tone={micCablePlaybackName ? "green" : "amber"}
            />
          </FlowRow>
          {!compact && (
            <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 0.75 }}>
              <Chip
                size="small"
                icon={<HeadphonesRoundedIcon sx={{ fontSize: 13 }} />}
                label={`A1 Monitor: ${shortLabel(headphonesName, "Pick Headphones", 28)}`}
                sx={{
                  height: 22,
                  fontSize: "0.66rem",
                  bgcolor: "rgba(41, 121, 255, 0.14)",
                  color: "#bfdbfe",
                  border: "1px solid rgba(96, 165, 250, 0.25)",
                }}
              />
              <Chip
                size="small"
                label="Windows Default Playback stays on Headphones"
                sx={{
                  height: 22,
                  fontSize: "0.66rem",
                  bgcolor: "rgba(15, 23, 42, 0.8)",
                  color: "#94a3b8",
                  border: "1px solid rgba(148, 163, 184, 0.2)",
                }}
              />
            </Box>
          )}
        </>
      )}

      {topology === "mixer-full-desktop" && (
        <>
          <FlowRow compact={compact}>
            <DiagramNode
              compact={compact}
              icon={<DesktopWindowsRoundedIcon />}
              title={
                compact
                  ? "Desktop"
                  : shortLabel(desktopCablePlaybackName, "Pick Playback Cable")
              }
              subtitle={
                desktopCableRecordingName
                  ? `In: ${shortLabel(desktopCableRecordingName, "", 20)}`
                  : "Win Default Playback"
              }
              tone={desktopCablePlaybackName ? "blue" : "amber"}
            />
            <Typography sx={{ color: "#64748b", fontSize: "0.7rem", fontWeight: 700 }}>
              +
            </Typography>
            <DiagramNode
              compact={compact}
              icon={<MicRoundedIcon />}
              title={compact ? "Mic" : shortLabel(micName, "Choose Your Mic")}
              subtitle="Mic Strip + FX"
              tone={micName ? "blue" : "amber"}
            />
            {includeSoundboard && !compact && (
              <>
                <Typography sx={{ color: "#64748b", fontSize: "0.7rem", fontWeight: 700 }}>
                  +
                </Typography>
                <DiagramNode
                  icon={<LibraryMusicRoundedIcon />}
                  title="Soundboard"
                  subtitle="A1 + B1"
                  tone="blue"
                />
              </>
            )}
            <FlowArrow compact={compact} />
            <DiagramNode
              compact={compact}
              icon={<TuneRoundedIcon />}
              title={compact ? "Mixer" : "Ducks Studio Mixer"}
              subtitle="A1 / B1 / B2"
              tone="gold"
            />
          </FlowRow>
          <FlowRow compact={compact}>
            <Box sx={{ width: compact ? 8 : 22, flexShrink: 0 }} />
            <FlowArrow compact={compact} />
            <DiagramNode
              compact={compact}
              icon={<HeadphonesRoundedIcon />}
              title={
                compact
                  ? "A1 Ears"
                  : shortLabel(headphonesName, "Pick Headphones")
              }
              subtitle="Bus A1 (Your Ears)"
              tone={headphonesName ? "blue" : "amber"}
            />
            <Typography sx={{ color: "#64748b", fontSize: "0.7rem", fontWeight: 700 }}>
              /
            </Typography>
            <DiagramNode
              compact={compact}
              icon={<RecordVoiceOverRoundedIcon />}
              title={
                compact
                  ? "B1 Mic Out"
                  : shortLabel(micCablePlaybackName, "Pick Mic Cable")
              }
              subtitle={
                micCableRecordingName
                  ? `Discord: ${shortLabel(micCableRecordingName, "", 20)}`
                  : "Bus B1 (Voice Chat)"
              }
              tone={micCablePlaybackName ? "green" : "amber"}
            />
          </FlowRow>
        </>
      )}
    </Box>
  );
};

export default SignalFlowDiagram;
