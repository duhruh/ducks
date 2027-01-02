import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import GraphicEqIcon from "@mui/icons-material/GraphicEq";
import MusicNoteIcon from "@mui/icons-material/MusicNote";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import StopIcon from "@mui/icons-material/Stop";
import VolumeUpIcon from "@mui/icons-material/VolumeUp";
import {
  Box,
  ButtonBase,
  IconButton,
  LinearProgress,
  Paper,
  Slider,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useEffect, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { useMidiLearn } from "../../contexts/MidiContext";
import { isBuiltinSoundPath } from "../../data/defaultSounds";
import { removeMidiMapping } from "../../reducers/midi";
import {
  formatMidiControlCode,
  formatMidiInputFriendly,
  getMidiTargetKey,
} from "../../services/MidiService";
import { selectMidi, useAppDispatch } from "../../store/hooks";
import { DECK_COLORS } from "../../theme";
import type { KeyBinding, MidiTarget, SoundItem } from "../../types/models";
import HotKeyEdit from "./HotKeyEdit";
import { generateSoundKey } from "./utils";

export interface AudioWrapProps {
  sound: SoundItem;
  binding: KeyBinding;
  currentKeyMap: Record<string, KeyBinding>;
  isPlaying: boolean;
  progress: number;
  onPlay: (sound: SoundItem) => void;
  onStop: (uuid: string) => void;
  onVolumePreview: (uuid: string, volume: number) => void;
  onAddKeyBinding: (binding: KeyBinding) => void;
  onRemoveKeyBinding: (binding: KeyBinding) => void;
  onDelete: () => void;
  onSoundVolumeChange: (uuid: string, volume: number) => void;
}

const AudioWrap = ({
  sound,
  binding,
  currentKeyMap,
  isPlaying,
  progress,
  onPlay,
  onStop,
  onVolumePreview,
  onAddKeyBinding,
  onRemoveKeyBinding,
  onDelete,
  onSoundVolumeChange,
}: AudioWrapProps) => {
  const [localVolume, setLocalVolume] = useState(sound.volume);
  const midi = useSelector(selectMidi, shallowEqual);
  const dispatch = useAppDispatch();
  const { midiMapMode, learningTargetKey, startLearnForTarget, openMidiMapMode } =
    useMidiLearn();

  useEffect(() => {
    setLocalVolume(sound.volume);
  }, [sound.volume]);

  const isBuiltin = isBuiltinSoundPath(sound.path);
  const soundKey = generateSoundKey(sound.uuid);
  const fullName = sound.name || sound.path.split(/[\\/]/).pop() || sound.path;
  const nameExtMatch = fullName.match(/\.([a-zA-Z0-9]+)$/);
  const pathExtMatch = sound.path.match(/\.([a-zA-Z0-9]+)$/);
  const ext = nameExtMatch
    ? nameExtMatch[1].toUpperCase()
    : pathExtMatch
    ? pathExtMatch[1].toUpperCase()
    : "AUDIO";
  const displayName = nameExtMatch
    ? fullName.slice(0, -nameExtMatch[0].length)
    : fullName;
  const volumePercent = Math.round(localVolume * 100);
  const midiTarget: MidiTarget = {
    kind: "soundboard.play",
    soundId: sound.uuid,
    label: `Sound · ${displayName}`,
  };
  const midiKey = getMidiTargetKey(midiTarget);
  const midiMapping = midi?.mappings?.[midiKey];
  const isMidiLearning = learningTargetKey === midiKey;

  return (
    <Paper
      elevation={0}
      sx={{
        position: "relative",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        borderRadius: "12px",
        background: isPlaying
          ? "linear-gradient(160deg, #244c88 0%, #193765 100%)"
          : isBuiltin
          ? "linear-gradient(160deg, #1f457d 0%, #1b3b6b 100%)"
          : "#1d3f73",
        border: `1px solid ${
          isMidiLearning
            ? DECK_COLORS.yellow
            : midiMapMode
            ? "rgba(34, 211, 238, 0.5)"
            : isPlaying
            ? "rgba(255, 212, 59, 0.85)"
            : isBuiltin
            ? "rgba(56, 189, 248, 0.3)"
            : "rgba(147, 197, 253, 0.18)"
        }`,
        boxShadow: isPlaying
          ? "0 0 0 1px rgba(255, 212, 59, 0.35), 0 0 22px rgba(41, 121, 255, 0.38), 0 12px 24px rgba(4, 14, 30, 0.45)"
          : "0 6px 16px rgba(4, 14, 30, 0.32)",
        transition: "border-color 150ms ease, box-shadow 150ms ease, transform 120ms ease",
        "&:hover": {
          borderColor: isPlaying
            ? "rgba(255, 212, 59, 0.95)"
            : "rgba(96, 165, 250, 0.45)",
          transform: "translateY(-1px)",
        },
        backgroundImage: "none",
      }}
    >
      {/* Large clickable trigger pad area */}
      <Box
        component="button"
        type="button"
        onClick={() => onPlay(sound)}
        aria-label={`Trigger ${displayName}`}
        sx={{
          width: "100%",
          textAlign: "left",
          border: 0,
          background: "transparent",
          cursor: "pointer",
          padding: "14px 14px 12px",
          display: "flex",
          alignItems: "flex-start",
          gap: 1.25,
          "&:hover .pad-icon-box": {
            bgcolor: isPlaying ? alpha("#ffd43b", 0.25) : alpha("#2979ff", 0.22),
            borderColor: isPlaying ? "#ffd43b" : "#60a5fa",
          },
          "&:active": {
            bgcolor: alpha("#ffd43b", 0.06),
          },
        }}
      >
        <Box
          className="pad-icon-box"
          sx={{
            width: 38,
            height: 38,
            borderRadius: "10px",
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            bgcolor: isPlaying ? alpha("#ffd43b", 0.18) : "#102544",
            border: `1px solid ${
              isPlaying
                ? alpha("#ffd43b", 0.55)
                : isBuiltin
                ? "rgba(56, 189, 248, 0.32)"
                : "rgba(147, 197, 253, 0.2)"
            }`,
            transition: "all 140ms ease",
          }}
        >
          {isPlaying ? (
            <GraphicEqIcon sx={{ fontSize: 20, color: "#ffd43b" }} />
          ) : (
            <MusicNoteIcon sx={{ fontSize: 19, color: "#60a5fa" }} />
          )}
        </Box>
        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
          <Typography
            variant="subtitle2"
            noWrap
            sx={{
              fontWeight: 700,
              color: "#f1f5f9",
              fontSize: "0.92rem",
              lineHeight: 1.3,
            }}
          >
            {displayName}
          </Typography>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mt: 0.35 }}>
            <Box
              component="span"
              sx={{
                fontSize: "0.6rem",
                fontWeight: 700,
                letterSpacing: "0.06em",
                px: 0.65,
                py: 0.15,
                borderRadius: "4px",
                color: isPlaying ? "#ffd43b" : "#b6cbe6",
                bgcolor: isPlaying ? alpha("#ffd43b", 0.14) : "#102544",
                border: `1px solid ${
                  isPlaying ? alpha("#ffd43b", 0.35) : "rgba(147, 197, 253, 0.18)"
                }`,
              }}
            >
              {ext}
            </Box>
            {isBuiltin && (
              <Box
                component="span"
                data-testid="builtin-sound-badge"
                sx={{
                  fontSize: "0.58rem",
                  fontWeight: 700,
                  letterSpacing: "0.06em",
                  px: 0.65,
                  py: 0.15,
                  borderRadius: "4px",
                  color: "#7dd3fc",
                  bgcolor: "rgba(56, 189, 248, 0.12)",
                  border: "1px solid rgba(56, 189, 248, 0.32)",
                }}
              >
                BUILT-IN
              </Box>
            )}
            {isPlaying && (
              <Typography
                variant="caption"
                sx={{
                  fontSize: "0.64rem",
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  color: "#4ade80",
                }}
              >
                PLAYING
              </Typography>
            )}
          </Box>
        </Box>
      </Box>

      {/* Volume control row */}
      <Box
        sx={{
          px: 1.75,
          pb: 1,
          display: "flex",
          alignItems: "center",
          gap: 1,
        }}
      >
        <VolumeUpIcon sx={{ fontSize: 15, color: "#64748b", flexShrink: 0 }} />
        <Slider
          size="small"
          value={localVolume}
          min={0}
          max={1}
          step={0.05}
          onChange={(_e, val) => {
            const numeric = Array.isArray(val) ? val[0] : val;
            setLocalVolume(numeric);
            onVolumePreview(sound.uuid, numeric);
          }}
          onChangeCommitted={(_e, val) => {
            const numeric = Array.isArray(val) ? val[0] : val;
            if (numeric !== sound.volume) {
              onSoundVolumeChange(sound.uuid, numeric);
            }
          }}
          data-testid="volume-slider"
          sx={{
            color: isPlaying ? "#ffd43b" : "#2979ff",
            "& .MuiSlider-thumb": {
              width: 12,
              height: 12,
              "&:hover, &.Mui-focusVisible": {
                boxShadow: "0 0 0 6px rgba(255, 212, 59, 0.16)",
              },
            },
            "& .MuiSlider-rail": {
              bgcolor: "#102544",
              opacity: 1,
            },
          }}
        />
        <Typography
          variant="caption"
          sx={{
            minWidth: 34,
            textAlign: "right",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
            fontSize: "0.7rem",
            fontWeight: 700,
            color: "#94a3b8",
          }}
        >
          {volumePercent}%
        </Typography>
      </Box>

      {/* Footer: Hotkey cap + transport/delete buttons */}
      <Box
        sx={{
          px: 1.5,
          py: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
          bgcolor: "rgba(16, 37, 68, 0.6)",
          borderTop: "1px solid rgba(147, 197, 253, 0.14)",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, minWidth: 0 }}>
          <HotKeyEdit
            compact
            name={soundKey}
            currentBinding={binding}
            currentKeyMap={currentKeyMap}
            onAddKeyBinding={onAddKeyBinding}
            onRemoveKeyBinding={onRemoveKeyBinding}
          />
          {(midiMapMode || midiMapping) && (
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.3, flexShrink: 0 }}>
              <Tooltip
                title={
                  midiMapping
                    ? `${formatMidiInputFriendly(midiMapping)} (${formatMidiControlCode(
                        midiMapping
                      )}) — click to ${midiMapMode ? "re-learn" : "edit"}`
                    : `Bind a MIDI pad or button to play ${displayName}`
                }
              >
                <ButtonBase
                  data-testid={`midi-bind-${midiKey}`}
                  onClick={() =>
                    midiMapMode
                      ? startLearnForTarget(midiTarget, "trigger")
                      : openMidiMapMode()
                  }
                  sx={{
                    height: 22,
                    px: 0.7,
                    borderRadius: "6px",
                    fontSize: "0.58rem",
                    fontWeight: 800,
                    whiteSpace: "nowrap",
                    color: isMidiLearning
                      ? "#071122"
                      : midiMapping
                      ? "#67e8f9"
                      : "#93c5fd",
                    bgcolor: isMidiLearning
                      ? DECK_COLORS.yellow
                      : midiMapping
                      ? "rgba(6, 182, 212, 0.16)"
                      : "rgba(41, 121, 255, 0.16)",
                    border: isMidiLearning
                      ? `1px solid ${DECK_COLORS.yellowLight}`
                      : midiMapping
                      ? "1px solid rgba(34, 211, 238, 0.42)"
                      : "1px dashed rgba(96, 165, 250, 0.55)",
                  }}
                >
                  {isMidiLearning
                    ? "Tap pad..."
                    : midiMapping
                    ? midi?.advancedMode
                      ? formatMidiControlCode(midiMapping)
                      : "MIDI"
                    : "Bind Pad"}
                </ButtonBase>
              </Tooltip>
              {midiMapMode && midiMapping && (
                <IconButton
                  size="small"
                  aria-label={`Clear MIDI pad for ${displayName}`}
                  onClick={() => dispatch(removeMidiMapping(midiKey))}
                  sx={{
                    width: 18,
                    height: 18,
                    p: 0,
                    color: "#94a3b8",
                    "&:hover": { color: DECK_COLORS.red },
                  }}
                >
                  <CloseRoundedIcon sx={{ fontSize: 12 }} />
                </IconButton>
              )}
            </Box>
          )}
        </Box>

        <Box sx={{ display: "flex", alignItems: "center", gap: 0.4 }}>
          <Tooltip title="Play">
            <IconButton
              size="small"
              onClick={() => onPlay(sound)}
              data-testid="play-sound-button"
              aria-label="Play"
              sx={{
                color: isPlaying ? "#071122" : "#cbd5e1",
                bgcolor: isPlaying ? "#ffd43b" : "#1d3f73",
                border: `1px solid ${
                  isPlaying ? "#ffd43b" : "rgba(147, 197, 253, 0.2)"
                }`,
                borderRadius: "7px",
                p: 0.55,
                "&:hover": {
                  bgcolor: isPlaying ? "#ffea70" : alpha("#2979ff", 0.28),
                  color: isPlaying ? "#071122" : "#f8fafc",
                },
              }}
            >
              <PlayArrowIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Tooltip>
          <Tooltip title="Stop">
            <IconButton
              size="small"
              onClick={() => onStop(sound.uuid)}
              data-testid="stop-sound-button"
              aria-label="Stop"
              sx={{
                color: "#cbd5e1",
                bgcolor: "#1d3f73",
                border: "1px solid rgba(147, 197, 253, 0.2)",
                borderRadius: "7px",
                p: 0.55,
                "&:hover": {
                  bgcolor: alpha("#f43f5e", 0.2),
                  color: "#fb7185",
                  borderColor: alpha("#f43f5e", 0.45),
                },
              }}
            >
              <StopIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Tooltip>
          <Tooltip title="Delete clip">
            <IconButton
              size="small"
              onClick={onDelete}
              data-testid="delete-sound-button"
              aria-label="Delete"
              sx={{
                color: "#b6cbe6",
                bgcolor: "#1d3f73",
                border: "1px solid rgba(147, 197, 253, 0.2)",
                borderRadius: "7px",
                p: 0.55,
                "&:hover": {
                  bgcolor: alpha("#f43f5e", 0.2),
                  color: "#fb7185",
                  borderColor: alpha("#f43f5e", 0.45),
                },
              }}
            >
              <DeleteOutlineIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {/* Bottom slim playback progress bar */}
      <LinearProgress
        variant="determinate"
        value={isPlaying ? Math.round(progress * 100) : 0}
        sx={{
          height: 3,
          bgcolor: "rgba(16, 37, 68, 0.85)",
          "& .MuiLinearProgress-bar": {
            bgcolor: "#ffd43b",
            transition: "transform 120ms linear",
          },
        }}
      />
    </Paper>
  );
};

export default AudioWrap;
