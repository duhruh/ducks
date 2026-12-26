import MusicNoteIcon from "@mui/icons-material/MusicNote";
import { Box, Typography } from "@mui/material";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { soundboardEngine, type SoundboardEngine } from "../../services/SoundboardEngine";
import type { KeyBinding, SoundItem } from "../../types/models";
import AudioWrap from "./AudioWrap";
import { generateSoundKey } from "./utils";

const EMPTY_BINDING: KeyBinding = {
  name: "Not defined",
  sequence: "",
  events: [],
};

export interface SoundListProps {
  currentKeyMap: Record<string, KeyBinding>;
  sounds: SoundItem[];
  allSounds?: SoundItem[];
  currentSoundDevice: string;
  onAddKeyBinding: (binding: KeyBinding) => void;
  onRemoveKeyBinding: (binding: KeyBinding) => void;
  onDeleteSound: (sound: SoundItem) => void;
  onGetStopAll: (fn: () => void) => void;
  onSoundVolumeChange: (uuid: string, volume: number) => void;
  onNativePlay?: (sound: SoundItem) => void;
  onNativeStop?: (uuid: string) => void;
  onNativeStopAll?: () => void;
  engine?: SoundboardEngine;
}

const SoundList = ({
  currentKeyMap,
  sounds,
  allSounds,
  currentSoundDevice,
  onAddKeyBinding,
  onRemoveKeyBinding,
  onDeleteSound,
  onGetStopAll,
  onSoundVolumeChange,
  onNativePlay,
  onNativeStop,
  onNativeStopAll,
  engine = soundboardEngine,
}: SoundListProps) => {
  const snapshot = useSyncExternalStore(engine.subscribe, engine.getSnapshot);
  const keyMapRef = useRef(currentKeyMap);
  const soundsRef = useRef(allSounds ?? sounds);

  useEffect(() => {
    keyMapRef.current = currentKeyMap;
  }, [currentKeyMap]);

  useEffect(() => {
    soundsRef.current = allSounds ?? sounds;
  }, [allSounds, sounds]);

  useEffect(() => {
    engine.syncSounds(allSounds ?? sounds);
  }, [engine, allSounds, sounds]);

  useEffect(() => {
    engine.setOutputDevice(currentSoundDevice);
  }, [engine, currentSoundDevice]);

  useEffect(() => {
    onGetStopAll(onNativeStopAll ?? engine.stopAll);
  }, [engine, onGetStopAll, onNativeStopAll]);

  useEffect(() => {
    return engine.attachKeyListener(
      () => keyMapRef.current,
      () => soundsRef.current
    );
  }, [engine]);

  if (sounds.length === 0) {
    return (
      <Box
        sx={{
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          p: 4,
        }}
      >
        <Box
          sx={{
            textAlign: "center",
            maxWidth: 380,
            p: 4,
            borderRadius: "14px",
            bgcolor: "#1d3f73",
            border: "1px dashed rgba(147, 197, 253, 0.3)",
          }}
        >
          <MusicNoteIcon sx={{ fontSize: 40, color: "#60a5fa", mb: 1.5, opacity: 0.8 }} />
          <Typography variant="h6" sx={{ color: "#f1f5f9", fontWeight: 700, mb: 0.5 }}>
            No clips loaded
          </Typography>
          <Typography variant="body2" sx={{ color: "#94a3b8" }}>
            Click Add Sounds or drag and drop audio files anywhere on this deck to populate your pads.
          </Typography>
        </Box>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        height: "100%",
        overflowY: "auto",
        pb: 3,
        pr: 0.5,
        "&::-webkit-scrollbar": { width: 7 },
        "&::-webkit-scrollbar-thumb": {
          background: "rgba(148, 163, 184, 0.2)",
          borderRadius: 4,
        },
      }}
    >
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
          gap: 2,
          alignContent: "start",
        }}
      >
        {sounds.map((sound) => {
          const keyId = generateSoundKey(sound.uuid);
          const binding = currentKeyMap[keyId] ?? EMPTY_BINDING;
          const isPlaying = snapshot.playingIds.has(sound.uuid);
          const progress = snapshot.progressById.get(sound.uuid) ?? 0;

          return (
            <AudioWrap
              key={sound.uuid}
              sound={sound}
              binding={binding}
              currentKeyMap={currentKeyMap}
              isPlaying={isPlaying}
              progress={progress}
              onPlay={onNativePlay ?? engine.play}
              onStop={onNativeStop ?? engine.stop}
              onVolumePreview={engine.setVolume}
              onAddKeyBinding={onAddKeyBinding}
              onRemoveKeyBinding={onRemoveKeyBinding}
              onDelete={() => {
                (onNativeStop ?? engine.stop)(sound.uuid);
                onDeleteSound(sound);
              }}
              onSoundVolumeChange={onSoundVolumeChange}
            />
          );
        })}
      </Box>
    </Box>
  );
};

export default SoundList;
