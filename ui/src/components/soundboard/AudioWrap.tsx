import DeleteIcon from "@mui/icons-material/Delete";
import GraphicEqIcon from "@mui/icons-material/GraphicEq";
import MusicNoteIcon from "@mui/icons-material/MusicNote";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import StopIcon from "@mui/icons-material/Stop";
import {
  Box,
  ButtonGroup,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Slider,
} from "@mui/material";
import { styled } from "@mui/material/styles";
import { useCallback, useEffect, useRef, useState } from "react";
import { toAudioUrl } from "../../core/utils";
import type { KeyBinding, SoundItem } from "../../types/models";
import ButtonGroupIconButton from "../ButtonGroupIconButton";
import HotKeyEdit from "./HotKeyEdit";
import { generateSoundKey, matchesKeyBinding } from "./utils";

const StyledFlexColumn = styled(Box)({
  flex: "33.3%",
});

const StyledActions = styled(Box)({
  display: "flex",
  flexDirection: "row",
  gap: "10px",
  alignItems: "center",
});

export interface SoundControls {
  play: () => void;
  stop: () => void;
}

export interface AudioWrapProps {
  sound: SoundItem;
  binding: KeyBinding;
  currentKeyMap: Record<string, KeyBinding>;
  currentSoundDevice: string;
  onAddKeyBinding: (binding: KeyBinding) => void;
  onRemoveKeyBinding: (binding: KeyBinding) => void;
  onControlsInitialized: (controls: SoundControls) => void;
  onDelete: () => void;
  onSoundVolumeChange: (uuid: string, volume: number) => void;
}

type AudioWithSinkId = HTMLAudioElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

const AudioWrap = ({
  sound,
  binding,
  currentKeyMap,
  currentSoundDevice,
  onAddKeyBinding,
  onRemoveKeyBinding,
  onControlsInitialized,
  onDelete,
  onSoundVolumeChange,
}: AudioWrapProps) => {
  const audioRef = useRef<AudioWithSinkId | null>(null);
  const [playing, setPlaying] = useState(false);

  const play = useCallback(() => {
    const el = audioRef.current;
    if (!el) {
      return;
    }
    el.currentTime = 0;
    el.volume = Math.max(0, Math.min(1, sound.volume));
    void el.play();
  }, [sound.volume]);

  const stop = useCallback(() => {
    const el = audioRef.current;
    if (!el) {
      return;
    }
    el.pause();
    el.currentTime = 0;
    setPlaying(false);
  }, []);

  useEffect(() => {
    onControlsInitialized({ play, stop });
  }, [onControlsInitialized, play, stop]);

  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.volume = Math.max(0, Math.min(1, sound.volume));
    }
  }, [sound.volume]);

  useEffect(() => {
    const el = audioRef.current;
    if (el && currentSoundDevice && typeof el.setSinkId === "function") {
      void el.setSinkId(currentSoundDevice).catch(() => {});
    }
  }, [currentSoundDevice]);

  const soundKey = generateSoundKey(sound.uuid);

  useEffect(() => {
    const activeBinding = currentKeyMap[soundKey];
    if (!activeBinding) {
      return;
    }
    const handler = (event: KeyboardEvent) => {
      if (matchesKeyBinding(activeBinding, event)) {
        play();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [currentKeyMap, soundKey, play]);

  const displayName = sound.path.split(/[\\/]/).pop() ?? sound.path;

  return (
    <ListItem disablePadding>
      <ListItemButton>
        <ListItemIcon>
          {playing ? <GraphicEqIcon color="primary" /> : <MusicNoteIcon />}
        </ListItemIcon>
        <ListItemText primary={displayName} secondary={sound.path} />
        <audio
          ref={audioRef}
          src={toAudioUrl(sound.path)}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
        />
        <StyledActions>
          <StyledFlexColumn>
            <Slider
              value={sound.volume}
              min={0}
              max={1}
              step={0.05}
              onChangeCommitted={(_e, val) => {
                const numeric = Array.isArray(val) ? val[0] : val;
                if (numeric !== sound.volume) {
                  onSoundVolumeChange(sound.uuid, numeric);
                }
              }}
              sx={{ width: "160px" }}
              data-testid="volume-slider"
            />
          </StyledFlexColumn>
          <StyledFlexColumn>
            <HotKeyEdit
              name={soundKey}
              currentBinding={binding}
              currentKeyMap={currentKeyMap}
              onAddKeyBinding={onAddKeyBinding}
              onRemoveKeyBinding={onRemoveKeyBinding}
            />
          </StyledFlexColumn>
          <StyledFlexColumn>
            <ButtonGroup>
              <ButtonGroupIconButton
                onClick={play}
                data-testid="play-sound-button"
                title="Play"
              >
                <PlayArrowIcon />
              </ButtonGroupIconButton>
              <ButtonGroupIconButton
                onClick={stop}
                data-testid="stop-sound-button"
                title="Stop"
              >
                <StopIcon />
              </ButtonGroupIconButton>
              <ButtonGroupIconButton
                onClick={onDelete}
                data-testid="delete-sound-button"
                title="Delete"
              >
                <DeleteIcon />
              </ButtonGroupIconButton>
            </ButtonGroup>
          </StyledFlexColumn>
        </StyledActions>
      </ListItemButton>
    </ListItem>
  );
};

export default AudioWrap;
