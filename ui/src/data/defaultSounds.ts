import type { SoundItem } from "../types/models";

export const BUILTIN_SOUND_PREFIX = "builtin://";

export function isBuiltinSoundPath(filePath: string): boolean {
  return filePath.startsWith(BUILTIN_SOUND_PREFIX);
}

export const DEFAULT_SOUNDBOARD_SOUNDS: ReadonlyArray<SoundItem> = [
  {
    uuid: "default-sound-sub-drop",
    name: "Sub Drop",
    path: `${BUILTIN_SOUND_PREFIX}sub-drop.wav`,
    volume: 0.8,
  },
  {
    uuid: "default-sound-quack-alert",
    name: "Quack Alert",
    path: `${BUILTIN_SOUND_PREFIX}quack-alert.wav`,
    volume: 0.8,
  },
  {
    uuid: "default-sound-rimshot",
    name: "Rimshot",
    path: `${BUILTIN_SOUND_PREFIX}rimshot.wav`,
    volume: 0.8,
  },
  {
    uuid: "default-sound-stab-hit",
    name: "Stab Hit",
    path: `${BUILTIN_SOUND_PREFIX}stab-hit.wav`,
    volume: 0.8,
  },
  {
    uuid: "default-sound-swoosh",
    name: "Swoosh",
    path: `${BUILTIN_SOUND_PREFIX}swoosh.wav`,
    volume: 0.8,
  },
  {
    uuid: "default-sound-ping",
    name: "Ping",
    path: `${BUILTIN_SOUND_PREFIX}ping.wav`,
    volume: 0.8,
  },
];

export function createDefaultSoundboardSounds(): SoundItem[] {
  return DEFAULT_SOUNDBOARD_SOUNDS.map((sound) => ({ ...sound }));
}
