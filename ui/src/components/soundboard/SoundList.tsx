import { Box, Container, List } from "@mui/material";
import { useCallback, useEffect, useRef } from "react";
import type { KeyBinding, SoundItem } from "../../types/models";
import AudioWrap, { type SoundControls } from "./AudioWrap";
import { generateSoundKey, matchesKeyBinding, SOUND_STOP_ALL } from "./utils";

const EMPTY_BINDING: KeyBinding = {
  name: "Not defined",
  sequence: "",
  events: [],
};

export interface SoundListProps {
  currentKeyMap: Record<string, KeyBinding>;
  sounds: SoundItem[];
  currentSoundDevice: string;
  onAddKeyBinding: (binding: KeyBinding) => void;
  onRemoveKeyBinding: (binding: KeyBinding) => void;
  onDeleteSound: (sound: SoundItem) => void;
  onGetStopAll: (fn: () => void) => void;
  onSoundVolumeChange: (uuid: string, volume: number) => void;
}

const SoundList = ({
  currentKeyMap,
  sounds,
  currentSoundDevice,
  onAddKeyBinding,
  onRemoveKeyBinding,
  onDeleteSound,
  onGetStopAll,
  onSoundVolumeChange,
}: SoundListProps) => {
  const controlsMapRef = useRef<Record<string, SoundControls>>({});

  const stopAllSounds = useCallback(() => {
    Object.values(controlsMapRef.current).forEach((ctrl) => ctrl.stop());
  }, []);

  useEffect(() => {
    onGetStopAll(stopAllSounds);
  }, [onGetStopAll, stopAllSounds]);

  useEffect(() => {
    const stopBinding = currentKeyMap[SOUND_STOP_ALL];
    if (!stopBinding) {
      return;
    }
    const handler = (event: KeyboardEvent) => {
      if (matchesKeyBinding(stopBinding, event)) {
        stopAllSounds();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [currentKeyMap, stopAllSounds]);

  return (
    <Container sx={{ height: "100%" }}>
      <Box sx={{ overflowY: "auto", maxHeight: "100%" }}>
        <List>
          {sounds.map((sound) => {
            const keyId = generateSoundKey(sound.uuid);
            const binding = currentKeyMap[keyId] ?? EMPTY_BINDING;
            return (
              <AudioWrap
                key={sound.uuid}
                sound={sound}
                binding={binding}
                currentKeyMap={currentKeyMap}
                currentSoundDevice={currentSoundDevice}
                onAddKeyBinding={onAddKeyBinding}
                onRemoveKeyBinding={onRemoveKeyBinding}
                onControlsInitialized={(controls) => {
                  controlsMapRef.current[sound.uuid] = controls;
                }}
                onDelete={() => {
                  delete controlsMapRef.current[sound.uuid];
                  onDeleteSound(sound);
                }}
                onSoundVolumeChange={onSoundVolumeChange}
              />
            );
          })}
        </List>
      </Box>
    </Container>
  );
};

export default SoundList;
