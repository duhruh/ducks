import type { KeyBinding, SerializedKeyEvent } from "../../types/models";

export const SOUND_STOP_ALL = "SOUND_STOP_ALL";
const AUDIO_OUTPUT = "audiooutput";
const AUDIO_INPUT = "audioinput";

export const generateSoundKey = (id: string): string => `SOUND_${id}`;

export const outputDeviceFilter = (d: MediaDeviceInfo): boolean =>
  d.kind === AUDIO_OUTPUT;

export const inputDeviceFilter = (d: MediaDeviceInfo): boolean =>
  d.kind === AUDIO_INPUT;

export const doesKeyBindingExist = (
  map: Record<string, KeyBinding>,
  sequence: string
): boolean => {
  return Object.values(map).some((binding) => binding.sequence === sequence);
};

export const formatKeySequence = (events: SerializedKeyEvent[]): string => {
  return events
    .map((e) => e.key || e.code)
    .filter((k) => k.length > 0)
    .join("+");
};

export const matchesKeyBinding = (
  binding: KeyBinding | undefined,
  event: KeyboardEvent
): boolean => {
  if (!binding || !binding.events || binding.events.length === 0) {
    return false;
  }
  const trigger = binding.events[binding.events.length - 1];
  const needsCtrl = binding.events.some((e) => e.ctrlKey || e.key === "Control");
  const needsAlt = binding.events.some((e) => e.altKey || e.key === "Alt");
  const needsShift = binding.events.some((e) => e.shiftKey || e.key === "Shift");
  const needsMeta = binding.events.some((e) => e.metaKey || e.key === "Meta");

  return (
    event.code === trigger.code &&
    event.ctrlKey === needsCtrl &&
    event.altKey === needsAlt &&
    event.shiftKey === needsShift &&
    event.metaKey === needsMeta
  );
};
