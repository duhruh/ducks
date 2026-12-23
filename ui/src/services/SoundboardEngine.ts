import { toAudioUrl } from "../core/utils";
import {
  generateSoundKey,
  matchesKeyBinding,
  SOUND_STOP_ALL,
} from "../components/soundboard/utils";
import type { KeyBinding, SoundItem } from "../types/models";

type AudioWithSinkId = HTMLAudioElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

export interface SoundboardSnapshot {
  playingIds: ReadonlySet<string>;
  progressById: ReadonlyMap<string, number>;
}

export type AudioFactory = (src: string) => AudioWithSinkId;

const clampVolume = (value: number): number => {
  if (Number.isNaN(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
};

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  return target.isContentEditable;
};

const defaultAudioFactory: AudioFactory = (src: string) => {
  const audio = new Audio(src) as AudioWithSinkId;
  audio.preload = "metadata";
  return audio;
};

export class SoundboardEngine {
  private audioElements = new Map<string, AudioWithSinkId>();
  private audioSrcById = new Map<string, string>();
  private audioCleanups = new Map<string, () => void>();
  private playingIds = new Set<string>();
  private progressById = new Map<string, number>();
  private outputDeviceId = "";
  private listeners = new Set<() => void>();
  private keyListenerCleanup: (() => void) | null = null;
  private audioFactory: AudioFactory;
  private snapshot: SoundboardSnapshot;

  constructor(audioFactory: AudioFactory = defaultAudioFactory) {
    this.audioFactory = audioFactory;
    this.snapshot = {
      playingIds: new Set<string>(),
      progressById: new Map<string, number>(),
    };
  }

  private emit(): void {
    this.snapshot = {
      playingIds: new Set(this.playingIds),
      progressById: new Map(this.progressById),
    };
    this.listeners.forEach((listener) => listener());
  }

  private applySinkId(el: AudioWithSinkId, deviceId: string): void {
    if (!deviceId || typeof el.setSinkId !== "function") {
      return;
    }
    try {
      const result = el.setSinkId(deviceId);
      if (result && typeof result.catch === "function") {
        void result.catch(() => {});
      }
    } catch {
      // Ignore sink errors in unsupported environments.
    }
  }

  private disposeAudio(uuid: string): boolean {
    const cleanup = this.audioCleanups.get(uuid);
    if (cleanup) {
      cleanup();
      this.audioCleanups.delete(uuid);
    }
    const el = this.audioElements.get(uuid);
    if (el) {
      el.pause();
      el.currentTime = 0;
      this.audioElements.delete(uuid);
    }
    this.audioSrcById.delete(uuid);
    const removedPlaying = this.playingIds.delete(uuid);
    const removedProgress = this.progressById.delete(uuid);
    return removedPlaying || removedProgress;
  }

  private ensureAudio(sound: SoundItem): AudioWithSinkId {
    const src = toAudioUrl(sound.path);
    const existing = this.audioElements.get(sound.uuid);
    const existingSrc = this.audioSrcById.get(sound.uuid);

    if (existing && existingSrc === src) {
      existing.volume = clampVolume(sound.volume);
      return existing;
    }

    if (existing) {
      this.disposeAudio(sound.uuid);
    }

    const el = this.audioFactory(src);
    el.volume = clampVolume(sound.volume);
    if (this.outputDeviceId) {
      this.applySinkId(el, this.outputDeviceId);
    }

    const onPlay = () => {
      if (!this.playingIds.has(sound.uuid)) {
        this.playingIds.add(sound.uuid);
        this.emit();
      }
    };

    const onPause = () => {
      const changed = this.playingIds.delete(sound.uuid);
      if (changed) {
        this.emit();
      }
    };

    const onEnded = () => {
      const hadPlaying = this.playingIds.delete(sound.uuid);
      const hadProgress = this.progressById.delete(sound.uuid);
      if (hadPlaying || hadProgress) {
        this.emit();
      }
    };

    const onTimeUpdate = () => {
      if (!el.duration || !Number.isFinite(el.duration) || el.duration <= 0) {
        return;
      }
      const next = Math.max(0, Math.min(1, el.currentTime / el.duration));
      const prev = this.progressById.get(sound.uuid);
      if (prev === undefined || Math.abs(next - prev) >= 0.005) {
        this.progressById.set(sound.uuid, next);
        this.emit();
      }
    };

    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);
    el.addEventListener("timeupdate", onTimeUpdate);

    this.audioElements.set(sound.uuid, el);
    this.audioSrcById.set(sound.uuid, src);
    this.audioCleanups.set(sound.uuid, () => {
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("timeupdate", onTimeUpdate);
    });

    return el;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): SoundboardSnapshot => {
    return this.snapshot;
  };

  syncSounds = (sounds: SoundItem[]): void => {
    const activeIds = new Set(sounds.map((s) => s.uuid));
    let dirty = false;

    for (const uuid of Array.from(this.audioElements.keys())) {
      if (!activeIds.has(uuid)) {
        if (this.disposeAudio(uuid)) {
          dirty = true;
        }
      }
    }

    for (const sound of sounds) {
      this.ensureAudio(sound);
    }

    if (dirty) {
      this.emit();
    }
  };

  play = (sound: SoundItem): void => {
    const el = this.ensureAudio(sound);
    el.currentTime = 0;
    el.volume = clampVolume(sound.volume);
    if (this.outputDeviceId) {
      this.applySinkId(el, this.outputDeviceId);
    }
    this.playingIds.add(sound.uuid);
    this.progressById.set(sound.uuid, 0);
    this.emit();

    try {
      const result = el.play();
      if (result && typeof result.catch === "function") {
        void result.catch(() => {
          const hadPlaying = this.playingIds.delete(sound.uuid);
          const hadProgress = this.progressById.delete(sound.uuid);
          if (hadPlaying || hadProgress) {
            this.emit();
          }
        });
      }
    } catch {
      this.playingIds.delete(sound.uuid);
      this.progressById.delete(sound.uuid);
      this.emit();
    }
  };

  stop = (uuid: string): void => {
    const el = this.audioElements.get(uuid);
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    const hadPlaying = this.playingIds.delete(uuid);
    const hadProgress = this.progressById.delete(uuid);
    if (hadPlaying || hadProgress) {
      this.emit();
    }
  };

  stopAll = (): void => {
    this.audioElements.forEach((el) => {
      el.pause();
      el.currentTime = 0;
    });
    if (this.playingIds.size > 0 || this.progressById.size > 0) {
      this.playingIds.clear();
      this.progressById.clear();
      this.emit();
    }
  };

  setVolume = (uuid: string, volume: number): void => {
    const el = this.audioElements.get(uuid);
    if (el) {
      el.volume = clampVolume(volume);
    }
  };

  setOutputDevice = (deviceId: string): void => {
    this.outputDeviceId = deviceId;
    if (!deviceId) {
      return;
    }
    this.audioElements.forEach((el) => {
      this.applySinkId(el, deviceId);
    });
  };

  attachKeyListener = (
    getKeyMap: () => Record<string, KeyBinding>,
    getSounds: () => SoundItem[]
  ): (() => void) => {
    if (this.keyListenerCleanup) {
      this.keyListenerCleanup();
      this.keyListenerCleanup = null;
    }

    const handler = (event: KeyboardEvent) => {
      if (event.repeat || isEditableTarget(event.target)) {
        return;
      }

      const keyMap = getKeyMap();
      const stopBinding = keyMap[SOUND_STOP_ALL];
      if (stopBinding && matchesKeyBinding(stopBinding, event)) {
        event.preventDefault();
        this.stopAll();
        return;
      }

      const sounds = getSounds();
      for (const sound of sounds) {
        const binding = keyMap[generateSoundKey(sound.uuid)];
        if (binding && matchesKeyBinding(binding, event)) {
          event.preventDefault();
          this.play(sound);
          return;
        }
      }
    };

    document.addEventListener("keydown", handler);
    const cleanup = () => {
      document.removeEventListener("keydown", handler);
      if (this.keyListenerCleanup === cleanup) {
        this.keyListenerCleanup = null;
      }
    };
    this.keyListenerCleanup = cleanup;
    return cleanup;
  };

  dispose = (): void => {
    if (this.keyListenerCleanup) {
      this.keyListenerCleanup();
      this.keyListenerCleanup = null;
    }
    for (const uuid of Array.from(this.audioElements.keys())) {
      this.disposeAudio(uuid);
    }
    this.playingIds.clear();
    this.progressById.clear();
    this.emit();
  };
}

export const soundboardEngine = new SoundboardEngine();

export default soundboardEngine;
