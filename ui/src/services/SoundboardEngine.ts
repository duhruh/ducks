import { toAudioUrl } from "../core/utils";
import {
  generateSoundKey,
  matchesKeyBinding,
  SOUND_STOP_ALL,
} from "../components/soundboard/utils";
import type { KeyBinding, SoundItem } from "../types/models";

type AudioWithSinkId = HTMLAudioElement & {
  sinkId?: string;
  setSinkId?: (sinkId: string) => Promise<void>;
};

export interface SoundboardSnapshot {
  playingIds: ReadonlySet<string>;
  progressById: ReadonlyMap<string, number>;
}

export interface AttachKeyListenerOptions {
  onPlay?: (sound: SoundItem) => void;
  onStopAll?: () => void;
  shouldIgnore?: (event: KeyboardEvent) => boolean;
}

export type AudioFactory = (src: string) => AudioWithSinkId;

const clampVolume = (value: number): number => {
  if (Number.isNaN(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
};

const NON_TEXT_INPUT_TYPES = new Set([
  "range",
  "checkbox",
  "radio",
  "button",
  "submit",
  "reset",
  "file",
  "color",
]);

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (tag === "INPUT") {
    const inputType = (target as HTMLInputElement).type?.toLowerCase() ?? "";
    return !NON_TEXT_INPUT_TYPES.has(inputType);
  }
  return false;
};

const defaultAudioFactory: AudioFactory = (src: string) => {
  const audio = new Audio(src) as AudioWithSinkId;
  audio.preload = "metadata";
  return audio;
};

const isDemoSound = (soundPath: string): boolean => soundPath.startsWith("demo://");

interface ActiveDemoPlayback {
  timerId: ReturnType<typeof setInterval>;
  gainNode: GainNode | null;
  stopAudio: () => void;
}

function getDemoDurationMs(soundPath: string): number {
  const lower = soundPath.toLowerCase();
  if (lower.includes("quack")) return 550;
  if (lower.includes("rimshot")) return 900;
  if (lower.includes("swoosh")) return 1000;
  if (lower.includes("airhorn")) return 1500;
  if (lower.includes("boom")) return 1400;
  if (lower.includes("crowd")) return 1800;
  return 800;
}

function getAudioContextConstructor(): (new () => AudioContext) | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as Window & {
    webkitAudioContext?: new () => AudioContext;
  };
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export class SoundboardEngine {
  private audioElements = new Map<string, AudioWithSinkId>();
  private audioSrcById = new Map<string, string>();
  private audioCleanups = new Map<string, () => void>();
  private appliedSinkById = new Map<string, string>();
  private playGenerationById = new Map<string, number>();
  private htmlPlaybackMonitor: ReturnType<typeof setInterval> | null = null;
  private demoPlaybacks = new Map<string, ActiveDemoPlayback>();
  private nativePlayingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private nativePlayingIds = new Set<string>();
  private nativeOptimisticUntil = new Map<string, number>();
  private nativeSyncActive = false;
  private audioCtx: AudioContext | null = null;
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

  private nextPlayGeneration(uuid: string): number {
    const next = (this.playGenerationById.get(uuid) ?? 0) + 1;
    this.playGenerationById.set(uuid, next);
    return next;
  }

  private isAudioElementBroken(el: AudioWithSinkId): boolean {
    return Boolean(el.error) || el.networkState === 3;
  }

  private applySinkId(uuid: string, el: AudioWithSinkId, deviceId: string): void {
    if (!deviceId || typeof el.setSinkId !== "function") {
      return;
    }
    if (this.appliedSinkById.get(uuid) === deviceId || el.sinkId === deviceId) {
      this.appliedSinkById.set(uuid, deviceId);
      return;
    }
    this.appliedSinkById.set(uuid, deviceId);
    try {
      const result = el.setSinkId(deviceId);
      if (result && typeof result.catch === "function") {
        void result.catch(() => {
          if (this.appliedSinkById.get(uuid) === deviceId) {
            this.appliedSinkById.delete(uuid);
          }
        });
      }
    } catch {
      if (this.appliedSinkById.get(uuid) === deviceId) {
        this.appliedSinkById.delete(uuid);
      }
    }
  }

  private hasActiveHtmlPlayback(): boolean {
    for (const uuid of this.playingIds) {
      if (
        this.audioElements.has(uuid) &&
        !this.nativePlayingIds.has(uuid) &&
        !this.demoPlaybacks.has(uuid)
      ) {
        return true;
      }
    }
    return false;
  }

  private stopHtmlPlaybackMonitor(): void {
    if (this.htmlPlaybackMonitor !== null) {
      clearInterval(this.htmlPlaybackMonitor);
      this.htmlPlaybackMonitor = null;
    }
  }

  private updateHtmlPlaybackMonitor(): void {
    if (!this.hasActiveHtmlPlayback()) {
      this.stopHtmlPlaybackMonitor();
      return;
    }
    if (this.htmlPlaybackMonitor !== null) {
      return;
    }
    this.htmlPlaybackMonitor = setInterval(() => {
      let changed = false;
      for (const uuid of Array.from(this.playingIds)) {
        if (this.nativePlayingIds.has(uuid) || this.demoPlaybacks.has(uuid)) {
          continue;
        }
        const el = this.audioElements.get(uuid);
        if (!el) {
          const hadPlaying = this.playingIds.delete(uuid);
          const hadProgress = this.progressById.delete(uuid);
          if (hadPlaying || hadProgress) {
            changed = true;
          }
          continue;
        }
        if (this.isAudioElementBroken(el)) {
          if (this.disposeAudio(uuid)) {
            changed = true;
          }
          continue;
        }
        if (el.ended || el.paused) {
          const hadPlaying = this.playingIds.delete(uuid);
          const hadProgress = el.ended ? this.progressById.delete(uuid) : false;
          if (hadPlaying || hadProgress) {
            changed = true;
          }
        }
      }
      if (!this.hasActiveHtmlPlayback()) {
        this.stopHtmlPlaybackMonitor();
      }
      if (changed) {
        this.emit();
      }
    }, 250);
  }

  private ensureAudioContext(): AudioContext | null {
    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) {
      return null;
    }
    try {
      if (!this.audioCtx || this.audioCtx.state === "closed") {
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === "suspended") {
        void this.audioCtx.resume().catch(() => {});
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  private stopDemoPlayback(uuid: string): boolean {
    const active = this.demoPlaybacks.get(uuid);
    if (!active) {
      return false;
    }
    this.demoPlaybacks.delete(uuid);
    clearInterval(active.timerId);
    try {
      active.stopAudio();
    } catch {
      // Ignore Web Audio teardown errors.
    }
    const hadPlaying = this.playingIds.delete(uuid);
    const hadProgress = this.progressById.delete(uuid);
    return hadPlaying || hadProgress;
  }

  private playDemoSound(sound: SoundItem): void {
    this.stopDemoPlayback(sound.uuid);

    const durationMs = getDemoDurationMs(sound.path);
    const durationSec = durationMs / 1000;
    const volume = clampVolume(sound.volume);
    let gainNode: GainNode | null = null;
    const cleanupNodes: Array<() => void> = [];

    const ctx = this.ensureAudioContext();
    if (ctx) {
      try {
        const now = ctx.currentTime;
        const master = ctx.createGain();
        master.gain.setValueAtTime(volume, now);
        master.connect(ctx.destination);
        gainNode = master;
        cleanupNodes.push(() => {
          master.disconnect();
        });

        const lower = sound.path.toLowerCase();
        if (lower.includes("airhorn")) {
          const freqs = [440, 554.37, 659.25];
          const env = ctx.createGain();
          env.gain.setValueAtTime(0.001, now);
          env.gain.exponentialRampToValueAtTime(0.28, now + 0.03);
          env.gain.setValueAtTime(0.26, now + 0.25);
          env.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
          env.gain.exponentialRampToValueAtTime(0.3, now + 0.36);
          env.gain.setValueAtTime(0.25, now + 1.05);
          env.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
          env.connect(master);
          for (const freq of freqs) {
            const osc = ctx.createOscillator();
            osc.type = "sawtooth";
            osc.frequency.setValueAtTime(freq, now);
            osc.frequency.linearRampToValueAtTime(freq * 1.01, now + durationSec);
            osc.connect(env);
            osc.start(now);
            osc.stop(now + durationSec + 0.05);
            cleanupNodes.push(() => {
              osc.stop();
              osc.disconnect();
            });
          }
          cleanupNodes.push(() => env.disconnect());
        } else if (lower.includes("quack")) {
          const osc = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const env = ctx.createGain();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(340, now);
          osc.frequency.exponentialRampToValueAtTime(210, now + 0.22);
          osc.frequency.setValueAtTime(360, now + 0.26);
          osc.frequency.exponentialRampToValueAtTime(190, now + durationSec);
          filter.type = "bandpass";
          filter.frequency.setValueAtTime(950, now);
          filter.frequency.exponentialRampToValueAtTime(520, now + 0.22);
          filter.frequency.setValueAtTime(1050, now + 0.26);
          filter.frequency.exponentialRampToValueAtTime(480, now + durationSec);
          filter.Q.setValueAtTime(4.5, now);
          env.gain.setValueAtTime(0.001, now);
          env.gain.exponentialRampToValueAtTime(0.65, now + 0.03);
          env.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
          env.gain.exponentialRampToValueAtTime(0.65, now + 0.29);
          env.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
          osc.connect(filter);
          filter.connect(env);
          env.connect(master);
          osc.start(now);
          osc.stop(now + durationSec + 0.05);
          cleanupNodes.push(() => {
            osc.stop();
            osc.disconnect();
            filter.disconnect();
            env.disconnect();
          });
        } else if (lower.includes("rimshot")) {
          const hit = (offset: number, freq: number) => {
            const osc = ctx.createOscillator();
            const env = ctx.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(freq, now + offset);
            osc.frequency.exponentialRampToValueAtTime(freq * 0.45, now + offset + 0.14);
            env.gain.setValueAtTime(0.001, now + offset);
            env.gain.exponentialRampToValueAtTime(0.55, now + offset + 0.005);
            env.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);
            osc.connect(env);
            env.connect(master);
            osc.start(now + offset);
            osc.stop(now + offset + 0.2);
            cleanupNodes.push(() => {
              osc.stop();
              osc.disconnect();
              env.disconnect();
            });
          };
          hit(0, 260);
          hit(0.22, 190);
          const noise = ctx.createBufferSource();
          noise.buffer = createNoiseBuffer(ctx, 0.45);
          const hp = ctx.createBiquadFilter();
          hp.type = "highpass";
          hp.frequency.setValueAtTime(2200, now + 0.42);
          const nEnv = ctx.createGain();
          nEnv.gain.setValueAtTime(0.001, now + 0.42);
          nEnv.gain.exponentialRampToValueAtTime(0.35, now + 0.43);
          nEnv.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
          noise.connect(hp);
          hp.connect(nEnv);
          nEnv.connect(master);
          noise.start(now + 0.42);
          noise.stop(now + durationSec + 0.05);
          cleanupNodes.push(() => {
            noise.stop();
            noise.disconnect();
            hp.disconnect();
            nEnv.disconnect();
          });
        } else if (lower.includes("crowd")) {
          const noise = ctx.createBufferSource();
          noise.buffer = createNoiseBuffer(ctx, durationSec);
          const bp = ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.setValueAtTime(1100, now);
          bp.Q.setValueAtTime(0.9, now);
          const env = ctx.createGain();
          env.gain.setValueAtTime(0.001, now);
          env.gain.exponentialRampToValueAtTime(0.38, now + 0.28);
          env.gain.setValueAtTime(0.32, now + durationSec * 0.6);
          env.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
          noise.connect(bp);
          bp.connect(env);
          env.connect(master);
          noise.start(now);
          noise.stop(now + durationSec + 0.05);
          cleanupNodes.push(() => {
            noise.stop();
            noise.disconnect();
            bp.disconnect();
            env.disconnect();
          });
        } else if (lower.includes("boom")) {
          const osc = ctx.createOscillator();
          const env = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(135, now);
          osc.frequency.exponentialRampToValueAtTime(34, now + durationSec);
          env.gain.setValueAtTime(0.001, now);
          env.gain.exponentialRampToValueAtTime(0.85, now + 0.015);
          env.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
          osc.connect(env);
          env.connect(master);
          osc.start(now);
          osc.stop(now + durationSec + 0.05);
          cleanupNodes.push(() => {
            osc.stop();
            osc.disconnect();
            env.disconnect();
          });
        } else if (lower.includes("swoosh")) {
          const noise = ctx.createBufferSource();
          noise.buffer = createNoiseBuffer(ctx, durationSec);
          const bp = ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.setValueAtTime(220, now);
          bp.frequency.exponentialRampToValueAtTime(3600, now + durationSec * 0.55);
          bp.frequency.exponentialRampToValueAtTime(300, now + durationSec);
          bp.Q.setValueAtTime(1.8, now);
          const env = ctx.createGain();
          env.gain.setValueAtTime(0.001, now);
          env.gain.exponentialRampToValueAtTime(0.42, now + durationSec * 0.45);
          env.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
          noise.connect(bp);
          bp.connect(env);
          env.connect(master);
          noise.start(now);
          noise.stop(now + durationSec + 0.05);
          cleanupNodes.push(() => {
            noise.stop();
            noise.disconnect();
            bp.disconnect();
            env.disconnect();
          });
        } else {
          const osc = ctx.createOscillator();
          const env = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(523.25, now);
          osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.12);
          env.gain.setValueAtTime(0.001, now);
          env.gain.exponentialRampToValueAtTime(0.4, now + 0.02);
          env.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
          osc.connect(env);
          env.connect(master);
          osc.start(now);
          osc.stop(now + durationSec + 0.05);
          cleanupNodes.push(() => {
            osc.stop();
            osc.disconnect();
            env.disconnect();
          });
        }
      } catch {
        // Ignore synthesis failures and still run visual progress lifecycle.
      }
    }

    const startedAt = Date.now();
    this.playingIds.add(sound.uuid);
    this.progressById.set(sound.uuid, 0);
    this.emit();

    const timerId = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const ratio = Math.min(1, elapsed / durationMs);
      if (ratio >= 1) {
        if (this.stopDemoPlayback(sound.uuid)) {
          this.emit();
        }
        return;
      }
      this.progressById.set(sound.uuid, ratio);
      this.emit();
    }, 50);

    this.demoPlaybacks.set(sound.uuid, {
      timerId,
      gainNode,
      stopAudio: () => {
        for (const cleanup of cleanupNodes) {
          try {
            cleanup();
          } catch {
            // Ignore node already stopped errors.
          }
        }
      },
    });
  }

  private clearNativeTimer(uuid: string): boolean {
    const timer = this.nativePlayingTimers.get(uuid);
    if (!timer) {
      return false;
    }
    clearTimeout(timer);
    this.nativePlayingTimers.delete(uuid);
    return true;
  }

  private disposeAudio(uuid: string): boolean {
    this.nextPlayGeneration(uuid);
    const demoChanged = this.stopDemoPlayback(uuid);
    const nativeChanged = this.clearNativeTimer(uuid);
    const cleanup = this.audioCleanups.get(uuid);
    if (cleanup) {
      cleanup();
      this.audioCleanups.delete(uuid);
    }
    const el = this.audioElements.get(uuid);
    if (el) {
      try {
        el.pause();
      } catch {
        // Ignore pause errors on broken media elements.
      }
      try {
        el.currentTime = 0;
      } catch {
        // Ignore seek errors on broken media elements.
      }
      this.audioElements.delete(uuid);
    }
    this.audioSrcById.delete(uuid);
    this.appliedSinkById.delete(uuid);
    const removedPlaying = this.playingIds.delete(uuid);
    const removedProgress = this.progressById.delete(uuid);
    this.updateHtmlPlaybackMonitor();
    return demoChanged || nativeChanged || removedPlaying || removedProgress;
  }

  private ensureAudio(sound: SoundItem): AudioWithSinkId {
    const src = toAudioUrl(sound.path);
    const existing = this.audioElements.get(sound.uuid);
    const existingSrc = this.audioSrcById.get(sound.uuid);

    if (
      existing &&
      existingSrc === src &&
      !this.isAudioElementBroken(existing)
    ) {
      existing.volume = clampVolume(sound.volume);
      return existing;
    }

    if (existing) {
      this.disposeAudio(sound.uuid);
    }

    const el = this.audioFactory(src);
    el.volume = clampVolume(sound.volume);
    if (this.outputDeviceId) {
      this.applySinkId(sound.uuid, el, this.outputDeviceId);
    }

    const onPlay = () => {
      if (!this.playingIds.has(sound.uuid)) {
        this.playingIds.add(sound.uuid);
        this.updateHtmlPlaybackMonitor();
        this.emit();
      }
    };

    const onPause = () => {
      const changed = this.playingIds.delete(sound.uuid);
      this.updateHtmlPlaybackMonitor();
      if (changed) {
        this.emit();
      }
    };

    const onEnded = () => {
      const hadPlaying = this.playingIds.delete(sound.uuid);
      const hadProgress = this.progressById.delete(sound.uuid);
      this.updateHtmlPlaybackMonitor();
      if (hadPlaying || hadProgress) {
        this.emit();
      }
    };

    const onError = () => {
      if (this.audioElements.get(sound.uuid) !== el) {
        return;
      }
      if (this.disposeAudio(sound.uuid)) {
        this.emit();
      }
    };

    const onTimeUpdate = () => {
      if (el.ended) {
        onEnded();
        return;
      }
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
    el.addEventListener("error", onError);
    el.addEventListener("timeupdate", onTimeUpdate);

    this.audioElements.set(sound.uuid, el);
    this.audioSrcById.set(sound.uuid, src);
    this.audioCleanups.set(sound.uuid, () => {
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("error", onError);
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

    for (const uuid of Array.from(this.demoPlaybacks.keys())) {
      if (!activeIds.has(uuid)) {
        if (this.stopDemoPlayback(uuid)) {
          dirty = true;
        }
      }
    }

    for (const sound of sounds) {
      if (isDemoSound(sound.path)) {
        const activeDemo = this.demoPlaybacks.get(sound.uuid);
        if (activeDemo?.gainNode && this.audioCtx) {
          activeDemo.gainNode.gain.setValueAtTime(
            clampVolume(sound.volume),
            this.audioCtx.currentTime
          );
        }
        continue;
      }
      this.ensureAudio(sound);
    }

    if (dirty) {
      this.emit();
    }
  };

  play = (sound: SoundItem): void => {
    if (isDemoSound(sound.path)) {
      this.playDemoSound(sound);
      return;
    }

    let el = this.ensureAudio(sound);
    if (el.seeking || this.isAudioElementBroken(el)) {
      this.disposeAudio(sound.uuid);
      el = this.ensureAudio(sound);
    }

    const wasEnded = Boolean(el.ended);
    let needsRecreate = false;
    try {
      el.currentTime = 0;
      if (
        wasEnded &&
        el.duration > 0 &&
        Number.isFinite(el.duration) &&
        el.currentTime >= el.duration - 0.01
      ) {
        needsRecreate = true;
      }
    } catch {
      needsRecreate = true;
    }

    if (needsRecreate) {
      this.disposeAudio(sound.uuid);
      el = this.ensureAudio(sound);
      try {
        el.currentTime = 0;
      } catch {
        // Ignore seek errors on a freshly created element.
      }
    }

    el.volume = clampVolume(sound.volume);
    if (this.outputDeviceId) {
      this.applySinkId(sound.uuid, el, this.outputDeviceId);
    }
    const gen = this.nextPlayGeneration(sound.uuid);
    this.playingIds.add(sound.uuid);
    this.progressById.set(sound.uuid, 0);
    this.updateHtmlPlaybackMonitor();
    this.emit();

    const activeEl = el;
    try {
      const result = activeEl.play();
      if (result && typeof result.then === "function") {
        void result.then(
          () => {
            if (this.playGenerationById.get(sound.uuid) !== gen) {
              return;
            }
            if (
              this.isAudioElementBroken(activeEl) ||
              activeEl.ended ||
              activeEl.paused
            ) {
              if (this.isAudioElementBroken(activeEl)) {
                this.disposeAudio(sound.uuid);
                this.emit();
                return;
              }
              const hadPlaying = this.playingIds.delete(sound.uuid);
              const hadProgress = this.progressById.delete(sound.uuid);
              this.updateHtmlPlaybackMonitor();
              if (hadPlaying || hadProgress) {
                this.emit();
              }
            }
          },
          () => {
            if (this.playGenerationById.get(sound.uuid) !== gen) {
              return;
            }
            if (this.isAudioElementBroken(activeEl)) {
              this.disposeAudio(sound.uuid);
              this.emit();
              return;
            }
            const hadPlaying = this.playingIds.delete(sound.uuid);
            const hadProgress = this.progressById.delete(sound.uuid);
            this.updateHtmlPlaybackMonitor();
            if (hadPlaying || hadProgress) {
              this.emit();
            }
          }
        );
      }
    } catch {
      if (this.isAudioElementBroken(activeEl)) {
        this.disposeAudio(sound.uuid);
      } else {
        this.playingIds.delete(sound.uuid);
        this.progressById.delete(sound.uuid);
        this.updateHtmlPlaybackMonitor();
      }
      this.emit();
    }
  };

  stop = (uuid: string): void => {
    this.nextPlayGeneration(uuid);
    const demoChanged = this.stopDemoPlayback(uuid);
    const nativeChanged = this.clearNativeTimer(uuid);
    const hadNativeState =
      this.nativePlayingIds.delete(uuid) ||
      this.nativeOptimisticUntil.delete(uuid);
    const el = this.audioElements.get(uuid);
    if (el) {
      try {
        el.pause();
      } catch {
        // Ignore pause errors on broken media elements.
      }
      try {
        el.currentTime = 0;
      } catch {
        // Ignore seek errors on broken media elements.
      }
      if (el.seeking || this.isAudioElementBroken(el)) {
        this.disposeAudio(uuid);
      }
    }
    const hadPlaying = this.playingIds.delete(uuid);
    const hadProgress = this.progressById.delete(uuid);
    this.updateHtmlPlaybackMonitor();
    if (demoChanged || nativeChanged || hadNativeState || hadPlaying || hadProgress) {
      this.emit();
    }
  };

  stopAll = (): void => {
    let demoChanged = false;
    for (const uuid of Array.from(this.demoPlaybacks.keys())) {
      if (this.stopDemoPlayback(uuid)) {
        demoChanged = true;
      }
    }
    let nativeChanged = false;
    for (const uuid of Array.from(this.nativePlayingTimers.keys())) {
      if (this.clearNativeTimer(uuid)) {
        nativeChanged = true;
      }
    }
    if (this.nativePlayingIds.size > 0 || this.nativeOptimisticUntil.size > 0) {
      this.nativePlayingIds.clear();
      this.nativeOptimisticUntil.clear();
      nativeChanged = true;
    }
    for (const [uuid, el] of Array.from(this.audioElements.entries())) {
      this.nextPlayGeneration(uuid);
      try {
        el.pause();
      } catch {
        // Ignore pause errors on broken media elements.
      }
      try {
        el.currentTime = 0;
      } catch {
        // Ignore seek errors on broken media elements.
      }
      if (el.seeking || this.isAudioElementBroken(el)) {
        this.disposeAudio(uuid);
      }
    }
    const hadPlaying = this.playingIds.size > 0 || this.progressById.size > 0;
    this.playingIds.clear();
    this.progressById.clear();
    this.updateHtmlPlaybackMonitor();
    if (demoChanged || nativeChanged || hadPlaying) {
      this.emit();
    }
  };

  setNativeSyncActive = (active: boolean): void => {
    this.nativeSyncActive = active;
    if (active) {
      for (const activeUuid of Array.from(this.nativePlayingTimers.keys())) {
        this.clearNativeTimer(activeUuid);
      }
      return;
    }

    let changed = false;
    const allNative = new Set([
      ...this.nativePlayingTimers.keys(),
      ...this.nativePlayingIds.values(),
      ...this.nativeOptimisticUntil.keys(),
    ]);
    for (const activeUuid of allNative) {
      this.clearNativeTimer(activeUuid);
      this.nativeOptimisticUntil.delete(activeUuid);
      this.nativePlayingIds.delete(activeUuid);
      if (this.playingIds.delete(activeUuid)) {
        changed = true;
      }
      if (this.progressById.delete(activeUuid)) {
        changed = true;
      }
    }
    this.updateHtmlPlaybackMonitor();
    if (changed) {
      this.emit();
    }
  };

  syncNativePlayingClips = (
    clips: ReadonlyArray<{ clipId: string; progress: number }>
  ): void => {
    this.nativeSyncActive = true;
    const now = Date.now();
    const liveById = new Map<string, number>();
    for (const clip of clips) {
      if (!clip?.clipId) continue;
      const clamped = Number.isFinite(clip.progress)
        ? Math.max(0, Math.min(1, clip.progress))
        : 0;
      liveById.set(clip.clipId, clamped);
    }

    let changed = false;

    for (const [clipId, progress] of liveById.entries()) {
      this.clearNativeTimer(clipId);
      this.nativeOptimisticUntil.delete(clipId);
      const wasPlaying = this.playingIds.has(clipId);
      const prevProgress = this.progressById.get(clipId);
      this.nativePlayingIds.add(clipId);
      this.playingIds.add(clipId);
      if (
        !wasPlaying ||
        prevProgress === undefined ||
        Math.abs(prevProgress - progress) >= 0.005
      ) {
        this.progressById.set(clipId, progress);
        changed = true;
      }
    }

    for (const trackedId of Array.from(this.nativePlayingIds)) {
      if (liveById.has(trackedId)) {
        continue;
      }
      const optimisticUntil = this.nativeOptimisticUntil.get(trackedId) ?? 0;
      if (now < optimisticUntil) {
        continue;
      }
      this.nativeOptimisticUntil.delete(trackedId);
      this.clearNativeTimer(trackedId);
      this.nativePlayingIds.delete(trackedId);
      const hadPlaying = this.playingIds.delete(trackedId);
      const hadProgress = this.progressById.delete(trackedId);
      if (hadPlaying || hadProgress) {
        changed = true;
      }
    }

    if (changed) {
      this.emit();
    }
  };

  markNativePlaying = (uuid: string, durationMs?: number): void => {
    this.clearNativeTimer(uuid);
    this.nativePlayingIds.add(uuid);
    this.nativeOptimisticUntil.set(uuid, Date.now() + 900);

    this.playingIds.add(uuid);
    this.progressById.set(uuid, this.nativeSyncActive ? 0 : 1);
    this.emit();

    // When a live StreamMixerMeters sync is active and no explicit test duration was given,
    // let the engine's authoritative activeClips list control progress & completion.
    if (this.nativeSyncActive && durationMs === undefined) {
      return;
    }

    let resolvedDurationMs = durationMs;
    if (resolvedDurationMs === undefined) {
      const el = this.audioElements.get(uuid);
      if (el && el.duration && Number.isFinite(el.duration) && el.duration > 0) {
        resolvedDurationMs = Math.max(350, Math.round(el.duration * 1000));
      } else {
        resolvedDurationMs = 2500;
      }
    }

    const timer = setTimeout(() => {
      this.nativePlayingTimers.delete(uuid);
      this.nativeOptimisticUntil.delete(uuid);
      this.nativePlayingIds.delete(uuid);
      const hadPlaying = this.playingIds.delete(uuid);
      const hadProgress = this.progressById.delete(uuid);
      if (hadPlaying || hadProgress) {
        this.emit();
      }
    }, Math.max(100, resolvedDurationMs));
    this.nativePlayingTimers.set(uuid, timer);
  };

  clearNativePlaying = (uuid?: string): void => {
    if (uuid !== undefined) {
      const hadTimer = this.clearNativeTimer(uuid);
      this.nativeOptimisticUntil.delete(uuid);
      const hadNative = this.nativePlayingIds.delete(uuid);
      const hadPlaying = this.playingIds.delete(uuid);
      const hadProgress = this.progressById.delete(uuid);
      if (hadTimer || hadNative || hadPlaying || hadProgress) {
        this.emit();
      }
      return;
    }

    let changed = false;
    const allNative = new Set([
      ...this.nativePlayingTimers.keys(),
      ...this.nativePlayingIds.values(),
    ]);
    for (const activeUuid of allNative) {
      this.clearNativeTimer(activeUuid);
      this.nativeOptimisticUntil.delete(activeUuid);
      this.nativePlayingIds.delete(activeUuid);
      if (this.playingIds.delete(activeUuid)) {
        changed = true;
      }
      if (this.progressById.delete(activeUuid)) {
        changed = true;
      }
    }
    if (changed) {
      this.emit();
    }
  };

  setVolume = (uuid: string, volume: number): void => {
    const clamped = clampVolume(volume);
    const demo = this.demoPlaybacks.get(uuid);
    if (demo?.gainNode && this.audioCtx) {
      demo.gainNode.gain.setValueAtTime(clamped, this.audioCtx.currentTime);
    }
    const el = this.audioElements.get(uuid);
    if (el) {
      el.volume = clamped;
    }
  };

  setOutputDevice = (deviceId: string): void => {
    this.outputDeviceId = deviceId;
    if (!deviceId) {
      return;
    }
    this.audioElements.forEach((el, uuid) => {
      this.applySinkId(uuid, el, deviceId);
    });
  };

  attachKeyListener = (
    getKeyMap: () => Record<string, KeyBinding>,
    getSounds: () => SoundItem[],
    options?: AttachKeyListenerOptions
  ): (() => void) => {
    if (this.keyListenerCleanup) {
      this.keyListenerCleanup();
      this.keyListenerCleanup = null;
    }

    const handlePlay = options?.onPlay ?? this.play;
    const handleStopAll = options?.onStopAll ?? this.stopAll;

    const handler = (event: KeyboardEvent) => {
      if (event.repeat || options?.shouldIgnore?.(event)) {
        return;
      }
      const hasModifierOrFunctionOrMedia =
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        /^F\d+$/.test(event.code) ||
        /^(Media|AudioVolume)/.test(event.code);
      if (isEditableTarget(event.target) && !hasModifierOrFunctionOrMedia) {
        return;
      }

      const keyMap = getKeyMap();
      const stopBinding = keyMap[SOUND_STOP_ALL];
      if (stopBinding && matchesKeyBinding(stopBinding, event)) {
        event.preventDefault();
        handleStopAll();
        return;
      }

      const sounds = getSounds();
      for (const sound of sounds) {
        const binding = keyMap[generateSoundKey(sound.uuid)];
        if (binding && matchesKeyBinding(binding, event)) {
          event.preventDefault();
          handlePlay(sound);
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
    for (const uuid of Array.from(this.nativePlayingTimers.keys())) {
      this.clearNativeTimer(uuid);
    }
    this.nativePlayingIds.clear();
    this.nativeOptimisticUntil.clear();
    this.nativeSyncActive = false;
    for (const uuid of Array.from(this.demoPlaybacks.keys())) {
      this.stopDemoPlayback(uuid);
    }
    for (const uuid of Array.from(this.audioElements.keys())) {
      this.disposeAudio(uuid);
    }
    if (this.audioCtx && this.audioCtx.state !== "closed") {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.stopHtmlPlaybackMonitor();
    this.appliedSinkById.clear();
    this.playGenerationById.clear();
    this.playingIds.clear();
    this.progressById.clear();
    this.emit();
  };
}

export const soundboardEngine = new SoundboardEngine();

export default soundboardEngine;
