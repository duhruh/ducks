import type {
  KeyBinding,
  MidiBinding,
  MidiInputPortStatus,
  MidiMapping,
  MidiMessageKind,
  MidiTarget,
  MidiTargetKind,
} from "../types/models";

/** Minimal structural Web MIDI types to stay strict-TS safe across environments. */
export interface WebMidiMessageEvent {
  data: Uint8Array | null;
}

export interface WebMidiInput {
  id: string;
  name?: string | null;
  state?: "connected" | "disconnected";
  connection?: "open" | "closed" | "pending";
  onmidimessage: ((event: WebMidiMessageEvent) => void) | null;
  onstatechange?: (() => void) | null;
  open?: () => Promise<WebMidiInput | void>;
  close?: () => Promise<WebMidiInput | void>;
}

export interface WebMidiAccess {
  inputs: Map<string, WebMidiInput> | Iterable<[string, WebMidiInput]>;
  onstatechange: (() => void) | null;
}

export type MidiLearnFilter = "continuous" | "trigger" | "any";

export interface MidiControlEvent {
  deviceName: string;
  channel: number;
  kind: MidiMessageKind;
  control: number;
  rawValue: number;
  normalized: number;
  pressed?: boolean;
  edge?: "press" | "release" | "none";
}

export interface MidiCapturedInput {
  deviceName: string;
  channel: number;
  kind: MidiMessageKind;
  control: number;
}

export interface MidiServiceStatus {
  supported: boolean;
  initialized: boolean;
  connected: boolean;
  permissionError: string | null;
  inputs: Array<{ id: string; name: string; opened?: boolean; error?: string }>;
  lastEvent: MidiControlEvent | null;
  backend?: "native" | "web" | "none";
}

type MidiControlListener = (event: MidiControlEvent) => void;
type MidiStatusListener = (status: MidiServiceStatus) => void;
type MidiLearnCallback = (captured: MidiCapturedInput) => void;

export function getMidiTargetKey(target: MidiTarget): string {
  switch (target.kind) {
    case "mixer.strip.gain":
      return `strip:${target.stripId ?? ""}:gain`;
    case "mixer.strip.mute":
      return `strip:${target.stripId ?? ""}:mute`;
    case "mixer.strip.solo":
      return `strip:${target.stripId ?? ""}:solo`;
    case "mixer.strip.mono":
      return `strip:${target.stripId ?? ""}:mono`;
    case "mixer.strip.route":
      return `strip:${target.stripId ?? ""}:route:${target.busId ?? ""}`;
    case "mixer.strip.fxBypass":
      return `strip:${target.stripId ?? ""}:fxBypass`;
    case "mixer.bus.gain":
      return `bus:${target.busId ?? ""}:gain`;
    case "mixer.bus.mute":
      return `bus:${target.busId ?? ""}:mute`;
    case "soundboard.play":
      return `sound:${target.soundId ?? ""}`;
    case "graph.param":
      return `graph:${target.graphId ?? ""}:${target.nodeId ?? ""}:${target.paramName ?? ""}`;
    case "voice.mute":
      return "voice:mute";
    case "voice.bypass":
      return "voice:bypass";
    case "voice.cyclePreset":
      return "voice:cyclePreset";
  }
}

const KEY_DISPLAY_NAMES: Record<string, string> = {
  Control: "Ctrl",
  Meta: "Win",
  " ": "Space",
  Spacebar: "Space",
  MediaPlayPause: "Play/Pause",
  MediaTrackNext: "Next",
  MediaTrackPrevious: "Prev",
  AudioVolumeMute: "Vol Mute",
  AudioVolumeUp: "Vol Up",
  AudioVolumeDown: "Vol Down",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
};

export function formatHotkeyLabel(binding: KeyBinding | null | undefined): string {
  if (!binding) {
    return "";
  }
  const events = binding.events ?? [];
  if (events.length > 0) {
    const parts = events
      .map((ev) => {
        const raw = ev.key || ev.code;
        if (!raw) return "";
        if (raw in KEY_DISPLAY_NAMES) {
          return KEY_DISPLAY_NAMES[raw];
        }
        return raw.length === 1 ? raw.toUpperCase() : raw;
      })
      .filter((p) => p.length > 0);
    if (parts.length > 0) {
      return parts.join("+");
    }
  }
  if (!binding.sequence) {
    return "";
  }
  return binding.sequence
    .split("+")
    .map((part) => {
      if (part in KEY_DISPLAY_NAMES) {
        return KEY_DISPLAY_NAMES[part];
      }
      return part.length === 1 ? part.toUpperCase() : part;
    })
    .filter((p) => p.length > 0)
    .join("+");
}

export function isContinuousMidiTarget(kind: MidiTargetKind): boolean {
  return (
    kind === "mixer.strip.gain" ||
    kind === "mixer.bus.gain" ||
    kind === "graph.param"
  );
}

export function parseMidiMessage(
  data: Uint8Array | null | undefined,
  deviceName: string
): MidiControlEvent | null {
  if (!data || data.length < 3) {
    return null;
  }

  const status = data[0];
  const command = status & 0xf0;
  const channel = status & 0x0f;

  // Control Change (0xB0..0xBF)
  if (command === 0xb0) {
    const control = data[1] & 0x7f;
    const rawValue = data[2] & 0x7f;
    return {
      deviceName,
      channel,
      kind: "cc",
      control,
      rawValue,
      normalized: rawValue / 127,
      pressed: rawValue >= 64,
    };
  }

  // 14-bit Pitch Bend (0xE0..0xEF)
  if (command === 0xe0) {
    const lsb = data[1] & 0x7f;
    const msb = data[2] & 0x7f;
    const rawValue = (msb << 7) | lsb;
    return {
      deviceName,
      channel,
      kind: "pitchbend",
      control: 0,
      rawValue,
      normalized: rawValue / 16383,
    };
  }

  // Note On (0x90..0x9F; velocity 0 acts as Note Off per MIDI spec)
  if (command === 0x90) {
    const control = data[1] & 0x7f;
    const velocity = data[2] & 0x7f;
    const pressed = velocity > 0;
    return {
      deviceName,
      channel,
      kind: "note",
      control,
      rawValue: velocity,
      normalized: pressed ? 1 : 0,
      pressed,
    };
  }

  // Note Off (0x80..0x8F)
  if (command === 0x80) {
    const control = data[1] & 0x7f;
    return {
      deviceName,
      channel,
      kind: "note",
      control,
      rawValue: 0,
      normalized: 0,
      pressed: false,
    };
  }

  // Ignore Clock, SysEx, and system messages (>= 0xF0).
  return null;
}

export function midiValueToRange(
  normalized: number,
  minValue: number,
  maxValue: number,
  invert = false,
  step?: number
): number {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(normalized) ? normalized : 0));
  const position = invert ? 1 - clamped : clamped;
  let value = minValue + position * (maxValue - minValue);
  if (step && step > 0) {
    value = Math.round(value / step) * step;
  }
  const low = Math.min(minValue, maxValue);
  const high = Math.max(minValue, maxValue);
  return Math.min(high, Math.max(low, value));
}

export function midiValueToDb(
  normalized: number,
  binding: Pick<MidiBinding, "minDb" | "maxDb" | "invert">
): number {
  const snapped = midiValueToRange(
    normalized,
    binding.minDb,
    binding.maxDb,
    Boolean(binding.invert),
    0.5
  );
  return Math.min(12, Math.max(-60, snapped));
}

export function normalizeMidiDeviceName(name: string | null | undefined): string {
  if (!name) return "";
  return name
    .trim()
    .replace(/^\d+-\s*/, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function doesEventMatchMapping(
  event: MidiControlEvent,
  mapping: Pick<MidiMapping, "deviceName" | "channel" | "kind" | "control" | "enabled">
): boolean {
  if (mapping.enabled === false) return false;
  if (event.kind !== mapping.kind) return false;
  if (mapping.channel >= 0 && event.channel !== mapping.channel) return false;
  if (event.control !== mapping.control) return false;
  if (
    mapping.deviceName &&
    event.deviceName !== mapping.deviceName &&
    normalizeMidiDeviceName(event.deviceName) !==
      normalizeMidiDeviceName(mapping.deviceName)
  ) {
    return false;
  }
  return true;
}

export function doesEventMatchBinding(
  event: MidiControlEvent,
  binding: MidiBinding
): boolean {
  return doesEventMatchMapping(event, binding);
}

/** Friendly plain-English hardware label for Simple mode (no CC/channel jargon). */
export function formatMidiInputFriendly(
  mapping: Pick<MidiMapping, "deviceName" | "kind">
): string {
  const name = mapping.deviceName || "MIDI Device";
  if (mapping.kind === "note") {
    return `${name} · Pad`;
  }
  return name;
}

/** Technical protocol code for Advanced mode and tooltips. */
export function formatMidiControlCode(
  mapping: Pick<MidiMapping, "kind" | "control" | "channel">
): string {
  if (mapping.kind === "pitchbend") {
    return mapping.channel < 0 ? "PB Any" : `PB ${mapping.channel + 1}`;
  }
  if (mapping.kind === "note") {
    return `Note ${mapping.control}`;
  }
  return `CC ${mapping.control}`;
}

export function formatMidiBindingShort(
  binding: Pick<MidiBinding, "kind" | "control" | "channel">
): string {
  return formatMidiControlCode(binding);
}

export function formatMidiBindingFull(
  binding: Pick<MidiBinding, "deviceName" | "kind" | "control" | "channel">
): string {
  const deviceLabel = binding.deviceName || "Any MIDI Device";
  const channelLabel =
    binding.channel < 0 ? "Ch Any" : `Ch ${binding.channel + 1}`;
  return `${deviceLabel} · ${channelLabel} · ${formatMidiControlCode(binding)}`;
}

export function formatMidiEventSummary(event: MidiControlEvent): string {
  const chLabel = `Ch ${event.channel + 1}`;
  if (event.kind === "note") {
    return `${event.deviceName} · ${chLabel} · Note ${event.control} (${
      event.pressed ? "press" : "release"
    })`;
  }
  const code = event.kind === "pitchbend" ? "PB" : `CC ${event.control}`;
  return `${event.deviceName} · ${chLabel} · ${code} = ${event.rawValue}`;
}

function getRequestMidiAccess():
  | ((options?: { sysex?: boolean }) => Promise<WebMidiAccess>)
  | null {
  if (typeof navigator === "undefined") {
    return null;
  }
  const nav = navigator as Navigator & {
    requestMIDIAccess?: (options?: { sysex?: boolean }) => Promise<WebMidiAccess>;
  };
  return typeof nav.requestMIDIAccess === "function"
    ? nav.requestMIDIAccess.bind(nav)
    : null;
}

const RETRY_DELAYS_MS = [600, 1500, 3000];

export class MidiService {
  private access: WebMidiAccess | null = null;
  private boundInputs = new Map<string, WebMidiInput>();
  private nativeBridgeRescan: (() => void) | null = null;
  private initialized = false;
  private initializingPromise: Promise<MidiServiceStatus> | null = null;
  private permissionError: string | null = null;
  private inputs: Array<{
    id: string;
    name: string;
    opened?: boolean;
    error?: string;
  }> = [];
  private lastEvent: MidiControlEvent | null = null;
  private lastRawValues = new Map<string, number>();
  private lastNormalizedValues = new Map<string, number>();
  private lastPressedStates = new Map<string, boolean>();
  private learnBaseline: Map<string, number> | null = null;
  private learnFilter: MidiLearnFilter = "any";
  private learnCallback: MidiLearnCallback | null = null;
  private controlListeners = new Set<MidiControlListener>();
  private statusListeners = new Set<MidiStatusListener>();
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryAttempts = 0;
  private lifecycleCleanup: (() => void) | null = null;

  isSupported(): boolean {
    return this.nativeBridgeRescan !== null || getRequestMidiAccess() !== null;
  }

  getStatus(): MidiServiceStatus {
    const hasOpenInput = this.inputs.some((inp) => inp.opened !== false);
    return {
      supported: this.isSupported(),
      initialized: this.initialized,
      connected: hasOpenInput,
      permissionError: this.permissionError,
      inputs: this.inputs.map((inp) => ({ ...inp })),
      lastEvent: this.lastEvent ? { ...this.lastEvent } : null,
      backend:
        this.nativeBridgeRescan !== null
          ? "native"
          : this.access !== null
          ? "web"
          : "none",
    };
  }

  /**
   * Connects or disconnects the native audio-engine MIDI stream bridge.
   * When active, Ducks reads Windows WinMM MIDI inputs directly through the
   * engine instead of Chromium Web MIDI (which can fail on file:// or Win11 MidiSrv).
   */
  setNativeBridge(rescanHandler: (() => void) | null): void {
    const wasActive = this.nativeBridgeRescan !== null;
    this.nativeBridgeRescan = rescanHandler;
    if (rescanHandler) {
      // Release any Web MIDI ports so only the native engine holds OS handles.
      this.closeInputs();
      this.access = null;
      this.initialized = true;
      this.permissionError = null;
      this.emitStatus();
    } else if (wasActive) {
      this.inputs = [];
      this.initialized = false;
      this.permissionError = null;
      this.emitStatus();
    }
  }

  applyNativeDevices(devices: ReadonlyArray<MidiInputPortStatus>): void {
    this.initialized = true;
    this.inputs = devices.map((d, idx) => ({
      id: d.id || `native-${idx}`,
      name: d.name?.trim() || `MIDI Input ${idx + 1}`,
      opened: d.opened !== false,
      error: d.error || undefined,
    }));
    const failed = this.inputs.filter((d) => d.opened === false && d.error);
    this.permissionError =
      failed.length > 0
        ? failed.map((d) => `${d.name}: ${d.error}`).join(" · ")
        : null;
    this.emitStatus();
  }

  handleNativePacket(
    deviceName: string,
    rawData: unknown
  ): MidiControlEvent | null {
    let bytes: Uint8Array | null = null;
    if (rawData instanceof Uint8Array) {
      bytes = rawData;
    } else if (rawData instanceof ArrayBuffer) {
      bytes = new Uint8Array(rawData);
    } else if (Array.isArray(rawData)) {
      bytes = Uint8Array.from(rawData as number[]);
    } else if (
      rawData &&
      typeof rawData === "object" &&
      Array.isArray((rawData as { data?: unknown }).data)
    ) {
      bytes = Uint8Array.from((rawData as { data: number[] }).data);
    }
    if (!bytes || bytes.length < 3) {
      return null;
    }
    return this.handleIncomingMessage(bytes, deviceName.trim() || "MIDI Input");
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private scheduleRetry(): void {
    if (this.retryTimer !== null || this.retryAttempts >= RETRY_DELAYS_MS.length) {
      return;
    }
    const delayMs = RETRY_DELAYS_MS[this.retryAttempts];
    this.retryAttempts += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.inputs.length === 0 || this.hasClosedBoundInput()) {
        void this.reopenAccess(false);
      }
    }, delayMs);
  }

  private hasClosedBoundInput(): boolean {
    for (const input of this.boundInputs.values()) {
      if (input.state !== "disconnected" && input.connection === "closed") {
        return true;
      }
    }
    return false;
  }

  private ensureLifecycleListeners(): void {
    if (this.lifecycleCleanup || typeof window === "undefined") {
      return;
    }
    const handleUnload = () => {
      this.closeInputs();
    };
    const handleFocus = () => {
      if (!this.initialized) {
        return;
      }
      if (this.inputs.length === 0 || this.hasClosedBoundInput()) {
        this.retryAttempts = 0;
        void this.reopenAccess(false);
      }
    };
    window.addEventListener("beforeunload", handleUnload);
    window.addEventListener("pagehide", handleUnload);
    window.addEventListener("focus", handleFocus);
    this.lifecycleCleanup = () => {
      window.removeEventListener("beforeunload", handleUnload);
      window.removeEventListener("pagehide", handleUnload);
      window.removeEventListener("focus", handleFocus);
    };
  }

  dispose(): void {
    this.closeInputs();
    if (this.lifecycleCleanup) {
      this.lifecycleCleanup();
      this.lifecycleCleanup = null;
    }
    this.nativeBridgeRescan = null;
    this.access = null;
    this.initialized = false;
    this.inputs = [];
  }

  closeInputs(): void {
    this.clearRetryTimer();
    if (this.access) {
      this.access.onstatechange = null;
    }
    for (const input of this.boundInputs.values()) {
      try {
        input.onmidimessage = null;
        if ("onstatechange" in input) {
          input.onstatechange = null;
        }
        if (typeof input.close === "function") {
          const result = input.close();
          if (result && typeof result.catch === "function") {
            void result.catch(() => {});
          }
        }
      } catch {
        // Ignore teardown errors on already-closed ports.
      }
    }
    this.boundInputs.clear();
  }

  private async reopenAccess(resetRetries: boolean): Promise<MidiServiceStatus> {
    if (resetRetries) {
      this.retryAttempts = 0;
    }
    this.closeInputs();
    this.access = null;
    this.initialized = false;
    return this.initialize();
  }

  async initialize(): Promise<MidiServiceStatus> {
    if (this.nativeBridgeRescan !== null) {
      return this.getStatus();
    }
    this.ensureLifecycleListeners();
    if (this.initializingPromise) {
      return this.initializingPromise;
    }
    if (this.initialized && this.access) {
      if (this.inputs.length === 0 || this.hasClosedBoundInput()) {
        return this.reopenAccess(true);
      }
      this.attachInputs();
      return this.getStatus();
    }

    const requestMidiAccess = getRequestMidiAccess();
    if (!requestMidiAccess) {
      this.initialized = true;
      this.permissionError = "Web MIDI is not supported in this environment.";
      this.emitStatus();
      return this.getStatus();
    }

    this.initializingPromise = (async () => {
      try {
        const access = await requestMidiAccess({ sysex: false });
        this.access = access;
        this.initialized = true;
        this.permissionError = null;
        access.onstatechange = () => {
          this.attachInputs();
        };
        this.attachInputs();
      } catch (err) {
        this.initialized = true;
        this.permissionError =
          err instanceof Error
            ? err.message
            : "MIDI access was denied or unavailable.";
        this.emitStatus();
      } finally {
        this.initializingPromise = null;
      }
      return this.getStatus();
    })();

    return this.initializingPromise;
  }

  async rescan(): Promise<MidiServiceStatus> {
    if (this.nativeBridgeRescan !== null) {
      this.nativeBridgeRescan();
      return this.getStatus();
    }
    return this.reopenAccess(true);
  }

  private attachInputs(): void {
    const nextInputs: Array<{ id: string; name: string }> = [];
    const activeIds = new Set<string>();
    let needsRetry = false;

    let pendingOpens = 0;
    if (this.access?.inputs) {
      for (const [id, input] of this.access.inputs) {
        if (input.state === "disconnected") {
          input.onmidimessage = null;
          if ("onstatechange" in input) {
            input.onstatechange = null;
          }
          continue;
        }
        activeIds.add(id);
        const name = input.name?.trim() || `MIDI Input ${nextInputs.length + 1}`;
        nextInputs.push({ id, name });

        // Retain a strong reference to each MIDIInput so V8 GC cannot sweep
        // the wrapper and silently drop onmidimessage callbacks.
        this.boundInputs.set(id, input);
        input.onmidimessage = (event: WebMidiMessageEvent) => {
          this.handleIncomingMessage(event.data, name);
        };
        if ("onstatechange" in input) {
          input.onstatechange = () => {
            if (input.state === "connected" && input.connection === "closed") {
              this.scheduleRetry();
            }
          };
        }
        if (typeof input.open === "function" && input.connection !== "open") {
          pendingOpens += 1;
          try {
            const openResult = input.open();
            if (openResult && typeof openResult.then === "function") {
              void openResult.then(
                () => {
                  if (!this.hasClosedBoundInput()) {
                    this.retryAttempts = 0;
                    this.clearRetryTimer();
                  }
                },
                () => {
                  this.scheduleRetry();
                }
              );
            }
          } catch {
            needsRetry = true;
          }
        }
      }
    }

    for (const [oldId, oldInput] of Array.from(this.boundInputs.entries())) {
      if (!activeIds.has(oldId)) {
        try {
          oldInput.onmidimessage = null;
          if ("onstatechange" in oldInput) {
            oldInput.onstatechange = null;
          }
          if (typeof oldInput.close === "function") {
            const closeRes = oldInput.close();
            if (closeRes && typeof closeRes.catch === "function") {
              void closeRes.catch(() => {});
            }
          }
        } catch {
          // Ignore close errors for disconnected ports.
        }
        this.boundInputs.delete(oldId);
      }
    }

    this.inputs = nextInputs;
    if (nextInputs.length === 0 || needsRetry) {
      this.scheduleRetry();
    } else if (pendingOpens === 0) {
      this.retryAttempts = 0;
      this.clearRetryTimer();
    }
    this.emitStatus();
  }

  /** Parses an incoming MIDI packet, tracks edges, updates lastEvent, and dispatches learn or control callbacks. */
  handleIncomingMessage(
    data: Uint8Array | null | undefined,
    deviceName: string
  ): MidiControlEvent | null {
    const parsed = parseMidiMessage(data, deviceName);
    if (!parsed) {
      return null;
    }

    const controlKey = `${parsed.deviceName}::${parsed.channel}::${parsed.kind}::${parsed.control}`;
    const prevRaw = this.lastRawValues.get(controlKey);
    const prevPressed = this.lastPressedStates.get(controlKey) ?? false;
    const valueChanged = prevRaw === undefined || prevRaw !== parsed.rawValue;

    let edge: "press" | "release" | "none" = "none";
    if (parsed.kind === "note") {
      const nextPressed = Boolean(parsed.pressed);
      edge =
        nextPressed !== prevPressed
          ? nextPressed
            ? "press"
            : "release"
          : "none";
      this.lastPressedStates.set(controlKey, nextPressed);
    } else if (parsed.kind === "cc") {
      const nextPressed = Boolean(parsed.pressed);
      edge =
        nextPressed !== prevPressed
          ? nextPressed
            ? "press"
            : "release"
          : "none";
      this.lastPressedStates.set(controlKey, nextPressed);
    }

    const eventWithEdge: MidiControlEvent = { ...parsed, edge };
    this.lastRawValues.set(controlKey, parsed.rawValue);
    this.lastNormalizedValues.set(controlKey, parsed.normalized);

    if (valueChanged || edge !== "none" || !this.lastEvent) {
      this.lastEvent = eventWithEdge;
      this.emitStatus();
    }

    if (this.learnCallback) {
      const filter = this.learnFilter;
      let shouldCapture = false;

      if (parsed.kind === "note") {
        shouldCapture =
          (filter === "trigger" || filter === "any") && edge === "press";
      } else {
        // Continuous CC or Pitch Bend
        const baseline = this.learnBaseline?.get(controlKey);
        const movedPastDeadzone =
          baseline === undefined || Math.abs(parsed.normalized - baseline) >= 0.03;

        if (filter === "continuous") {
          shouldCapture = movedPastDeadzone;
        } else if (filter === "trigger") {
          shouldCapture =
            parsed.kind === "cc" && edge === "press" && movedPastDeadzone;
        } else {
          // "any"
          shouldCapture = movedPastDeadzone;
        }
      }

      if (!shouldCapture) {
        return eventWithEdge;
      }

      const cb = this.learnCallback;
      this.learnCallback = null;
      this.learnBaseline = null;
      this.learnFilter = "any";
      cb({
        deviceName: parsed.deviceName,
        channel: parsed.channel,
        kind: parsed.kind,
        control: parsed.control,
      });
      return eventWithEdge;
    }

    // Deduplicate stationary continuous polling packets so sliders don't fight mouse drags.
    if (parsed.kind !== "note" && !valueChanged && edge === "none") {
      return eventWithEdge;
    }
    if (parsed.kind === "note" && edge === "none") {
      return eventWithEdge;
    }

    for (const listener of this.controlListeners) {
      listener(eventWithEdge);
    }
    return eventWithEdge;
  }

  startLearn(callback: MidiLearnCallback, filter: MidiLearnFilter = "any"): void {
    this.learnBaseline = new Map(this.lastNormalizedValues);
    this.learnFilter = filter;
    this.learnCallback = callback;
  }

  cancelLearn(): void {
    this.learnCallback = null;
    this.learnBaseline = null;
    this.learnFilter = "any";
  }

  isLearning(): boolean {
    return this.learnCallback !== null;
  }

  subscribeControl(listener: MidiControlListener): () => void {
    this.controlListeners.add(listener);
    return () => {
      this.controlListeners.delete(listener);
    };
  }

  subscribeStatus(listener: MidiStatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private emitStatus(): void {
    const snapshot = this.getStatus();
    for (const listener of this.statusListeners) {
      listener(snapshot);
    }
  }
}

export const midiService = new MidiService();
