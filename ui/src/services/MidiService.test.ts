import { afterEach, describe, expect, it, vi } from "vitest";
import {
  doesEventMatchBinding,
  doesEventMatchMapping,
  formatHotkeyLabel,
  formatMidiBindingFull,
  formatMidiBindingShort,
  formatMidiControlCode,
  formatMidiEventSummary,
  formatMidiInputFriendly,
  getMidiTargetKey,
  MidiService,
  midiValueToDb,
  midiValueToRange,
  parseMidiMessage,
  type WebMidiAccess,
  type WebMidiInput,
} from "./MidiService";

function createMockAccess(initialInputs: WebMidiInput[]): {
  access: WebMidiAccess;
  inputsMap: Map<string, WebMidiInput>;
} {
  const inputsMap = new Map<string, WebMidiInput>();
  for (const input of initialInputs) {
    inputsMap.set(input.id, input);
  }
  const access: WebMidiAccess = {
    inputs: inputsMap,
    onstatechange: null,
  };
  return { access, inputsMap };
}

describe("MidiService helpers", () => {
  it("parses Control Change, Pitch Bend, Note On, and Note Off messages", () => {
    expect(parseMidiMessage(new Uint8Array([0xb2, 7, 127]), "Nano Slider")).toEqual({
      deviceName: "Nano Slider",
      channel: 2,
      kind: "cc",
      control: 7,
      rawValue: 127,
      normalized: 1,
      pressed: true,
    });

    const pb = parseMidiMessage(new Uint8Array([0xe0, 0x00, 0x40]), "MCU Fader");
    expect(pb?.kind).toBe("pitchbend");
    expect(pb?.channel).toBe(0);
    expect(pb?.rawValue).toBe(8192);
    expect(pb?.normalized).toBeCloseTo(8192 / 16383, 5);

    expect(parseMidiMessage(new Uint8Array([0x99, 36, 100]), "MPK Mini")).toEqual({
      deviceName: "MPK Mini",
      channel: 9,
      kind: "note",
      control: 36,
      rawValue: 100,
      normalized: 1,
      pressed: true,
    });

    // Note On with velocity 0 acts as Note Off
    expect(parseMidiMessage(new Uint8Array([0x99, 36, 0]), "MPK Mini")).toEqual({
      deviceName: "MPK Mini",
      channel: 9,
      kind: "note",
      control: 36,
      rawValue: 0,
      normalized: 0,
      pressed: false,
    });

    expect(parseMidiMessage(new Uint8Array([0x89, 36, 64]), "MPK Mini")).toEqual({
      deviceName: "MPK Mini",
      channel: 9,
      kind: "note",
      control: 36,
      rawValue: 0,
      normalized: 0,
      pressed: false,
    });
  });

  it("ignores Clock, SysEx, and short messages", () => {
    expect(parseMidiMessage(new Uint8Array([0xf8]), "Clock")).toBeNull();
    expect(parseMidiMessage(new Uint8Array([0xf0, 0x7e, 0xf7]), "SysEx")).toBeNull();
    expect(parseMidiMessage(new Uint8Array([0xb0, 7]), "Short")).toBeNull();
    expect(parseMidiMessage(null, "Empty")).toBeNull();
  });

  it("scales, snaps, inverts, and clamps range and dB values", () => {
    expect(midiValueToDb(0, { minDb: -60, maxDb: 0 })).toBe(-60);
    expect(midiValueToDb(1, { minDb: -60, maxDb: 0 })).toBe(0);
    expect(midiValueToDb(0.5, { minDb: -60, maxDb: 0 })).toBe(-30);
    expect(midiValueToDb(1, { minDb: -60, maxDb: 12 })).toBe(12);
    expect(midiValueToDb(0, { minDb: -60, maxDb: 0, invert: true })).toBe(0);
    expect(midiValueToDb(1.5, { minDb: -60, maxDb: 20 })).toBe(12);
    expect(midiValueToDb(-0.5, { minDb: -80, maxDb: 0 })).toBe(-60);
    expect(midiValueToRange(0.5, 0, 1)).toBeCloseTo(0.5, 4);
    expect(midiValueToRange(0.25, 0, 1, true)).toBeCloseTo(0.75, 4);
  });

  it("matches mappings, respects wildcard channel / disabled flag, and formats labels", () => {
    const binding = {
      deviceName: "Nano Slider",
      channel: 0,
      kind: "cc" as const,
      control: 7,
      minDb: -60,
      maxDb: 0,
    };
    const event = {
      deviceName: "Nano Slider",
      channel: 9,
      kind: "cc" as const,
      control: 7,
      rawValue: 64,
      normalized: 64 / 127,
    };
    expect(doesEventMatchBinding(event, binding)).toBe(false);
    expect(doesEventMatchBinding(event, { ...binding, channel: -1 })).toBe(true);
    expect(
      doesEventMatchMapping(event, { ...binding, channel: -1, enabled: false })
    ).toBe(false);
    expect(formatMidiBindingShort(binding)).toBe("CC 7");
    expect(formatMidiControlCode({ kind: "note", control: 36, channel: 9 })).toBe("Note 36");
    expect(formatMidiInputFriendly({ deviceName: "MPK Mini", kind: "note" })).toBe("MPK Mini · Pad");
    expect(formatMidiInputFriendly({ deviceName: "nano. slider", kind: "cc" })).toBe("nano. slider");
    expect(formatMidiBindingFull({ ...binding, channel: -1 })).toBe("Nano Slider · Ch Any · CC 7");
    expect(formatMidiEventSummary({ ...event, kind: "note", control: 36, pressed: true })).toBe(
      "Nano Slider · Ch 10 · Note 36 (press)"
    );
    expect(getMidiTargetKey({ kind: "mixer.strip.route", stripId: "s1", busId: "B2" })).toBe(
      "strip:s1:route:B2"
    );
    expect(
      getMidiTargetKey({
        kind: "graph.param",
        graphId: "g1",
        nodeId: "n1",
        paramName: "Mix",
      })
    ).toBe("graph:g1:n1:Mix");
  });
});

describe("MidiService lifecycle", () => {
  const originalRequestMidi = (navigator as Navigator & { requestMIDIAccess?: unknown })
    .requestMIDIAccess;

  afterEach(() => {
    Object.defineProperty(navigator, "requestMIDIAccess", {
      value: originalRequestMidi,
      configurable: true,
      writable: true,
    });
    vi.restoreAllMocks();
  });

  it("initializes Web MIDI, tracks hot-plug state changes, and emits note edges", async () => {
    const input1: WebMidiInput = {
      id: "in-1",
      name: "MPK Mini",
      state: "connected",
      onmidimessage: null,
    };
    const { access, inputsMap } = createMockAccess([input1]);
    Object.defineProperty(navigator, "requestMIDIAccess", {
      value: vi.fn().mockResolvedValue(access),
      configurable: true,
      writable: true,
    });

    const service = new MidiService();
    const controlSpy = vi.fn();
    service.subscribeControl(controlSpy);

    const status = await service.initialize();
    expect(status.connected).toBe(true);

    // Note press -> release edges
    input1.onmidimessage?.({ data: new Uint8Array([0x99, 36, 110]) });
    input1.onmidimessage?.({ data: new Uint8Array([0x99, 36, 110]) }); // duplicate ignored
    input1.onmidimessage?.({ data: new Uint8Array([0x89, 36, 0]) });
    expect(controlSpy).toHaveBeenCalledTimes(2);
    expect(controlSpy.mock.calls[0][0].edge).toBe("press");
    expect(controlSpy.mock.calls[1][0].edge).toBe("release");

    // Hot-plug a second device
    const input2: WebMidiInput = {
      id: "in-2",
      name: "nano. slider",
      state: "connected",
      onmidimessage: null,
    };
    inputsMap.set("in-2", input2);
    access.onstatechange?.();
    expect(service.getStatus().inputs).toHaveLength(2);
  });

  it("filters learn mode by trigger vs continuous and ignores polling jitter", () => {
    const service = new MidiService();
    const learnSpy = vi.fn();

    // Trigger learn ignores continuous CC sweeps below threshold & Pitch Bend, captures Note press
    service.startLearn(learnSpy, "trigger");
    service.handleIncomingMessage(new Uint8Array([0xe0, 0, 64]), "MCU");
    service.handleIncomingMessage(new Uint8Array([0xb0, 7, 30]), "Slider");
    expect(learnSpy).not.toHaveBeenCalled();

    service.handleIncomingMessage(new Uint8Array([0x99, 36, 100]), "MPK Mini");
    expect(learnSpy).toHaveBeenCalledWith({
      deviceName: "MPK Mini",
      channel: 9,
      kind: "note",
      control: 36,
    });

    // Continuous learn ignores Note pads and polling jitter
    const learnSpy2 = vi.fn();
    service.handleIncomingMessage(new Uint8Array([0xb2, 62, 104]), "nano. slider");
    service.startLearn(learnSpy2, "continuous");
    service.handleIncomingMessage(new Uint8Array([0x99, 36, 127]), "MPK Mini");
    service.handleIncomingMessage(new Uint8Array([0xb2, 62, 104]), "nano. slider");
    service.handleIncomingMessage(new Uint8Array([0xb2, 62, 105]), "nano. slider");
    expect(learnSpy2).not.toHaveBeenCalled();

    service.handleIncomingMessage(new Uint8Array([0xb2, 62, 80]), "nano. slider");
    expect(learnSpy2).toHaveBeenCalledWith({
      deviceName: "nano. slider",
      channel: 2,
      kind: "cc",
      control: 62,
    });
  });

  it("deduplicates stationary CC polling packets for control listeners", () => {
    const service = new MidiService();
    const controlSpy = vi.fn();
    service.subscribeControl(controlSpy);

    service.handleIncomingMessage(new Uint8Array([0xb1, 14, 50]), "Nano Slider");
    service.handleIncomingMessage(new Uint8Array([0xb1, 14, 50]), "Nano Slider");
    service.handleIncomingMessage(new Uint8Array([0xb1, 14, 55]), "Nano Slider");
    expect(controlSpy).toHaveBeenCalledTimes(2);
  });

  it("formats hotkey labels and resolves voice target keys", () => {
    expect(getMidiTargetKey({ kind: "voice.mute" })).toBe("voice:mute");
    expect(getMidiTargetKey({ kind: "voice.bypass" })).toBe("voice:bypass");
    expect(getMidiTargetKey({ kind: "voice.cyclePreset" })).toBe(
      "voice:cyclePreset"
    );

    expect(
      formatHotkeyLabel({
        name: "Mute",
        sequence: "Control+Shift+m",
        events: [
          {
            key: "Control",
            code: "ControlLeft",
            altKey: false,
            ctrlKey: true,
            metaKey: false,
            shiftKey: false,
            charCode: 0,
            keyCode: 17,
            which: 17,
          },
          {
            key: "Shift",
            code: "ShiftLeft",
            altKey: false,
            ctrlKey: true,
            metaKey: false,
            shiftKey: true,
            charCode: 0,
            keyCode: 16,
            which: 16,
          },
          {
            key: "m",
            code: "KeyM",
            altKey: false,
            ctrlKey: true,
            metaKey: false,
            shiftKey: true,
            charCode: 0,
            keyCode: 77,
            which: 77,
          },
        ],
      })
    ).toBe("Ctrl+Shift+M");

    expect(
      formatHotkeyLabel({
        name: "Media",
        sequence: "MediaPlayPause",
        events: [],
      })
    ).toBe("Play/Pause");
  });

  it("matches Windows WinMM numeric prefixes and re-opens / rescans MIDI ports cleanly", async () => {
    expect(
      doesEventMatchMapping(
        {
          deviceName: "2- nano. slider",
          channel: 0,
          kind: "cc",
          control: 7,
          rawValue: 127,
          normalized: 1,
        },
        {
          deviceName: "nano. slider",
          channel: 0,
          kind: "cc",
          control: 7,
          enabled: true,
        }
      )
    ).toBe(true);

    const open1 = vi.fn().mockResolvedValue(undefined);
    const close1 = vi.fn().mockResolvedValue(undefined);
    const input1: WebMidiInput = {
      id: "in-1",
      name: "nano. slider",
      state: "connected",
      connection: "closed",
      onmidimessage: null,
      open: open1,
      close: close1,
    };
    const first = createMockAccess([input1]);

    const open2 = vi.fn().mockResolvedValue(undefined);
    const close2 = vi.fn().mockResolvedValue(undefined);
    const input2: WebMidiInput = {
      id: "in-2",
      name: "nano. slider",
      state: "connected",
      connection: "closed",
      onmidimessage: null,
      open: open2,
      close: close2,
    };
    const second = createMockAccess([input2]);

    const requestMidiMock = vi
      .fn()
      .mockResolvedValueOnce(first.access)
      .mockResolvedValueOnce(second.access);

    Object.defineProperty(navigator, "requestMIDIAccess", {
      value: requestMidiMock,
      configurable: true,
      writable: true,
    });

    const service = new MidiService();
    try {
      await service.initialize();
      expect(open1).toHaveBeenCalledTimes(1);
      expect(requestMidiMock).toHaveBeenCalledTimes(1);

      // Rescan closes previous port handles and requests fresh MIDIAccess.
      await service.rescan();
      expect(close1).toHaveBeenCalledTimes(1);
      expect(requestMidiMock).toHaveBeenCalledTimes(2);
      expect(open2).toHaveBeenCalledTimes(1);

      // beforeunload gracefully releases open MIDI ports for Windows WinMM.
      window.dispatchEvent(new Event("beforeunload"));
      expect(close2).toHaveBeenCalledTimes(1);
    } finally {
      service.dispose();
    }
  });

  it("streams native OS MIDI devices, errors, and raw packets via native bridge", async () => {
    const service = new MidiService();
    const rescanSpy = vi.fn();
    const controlSpy = vi.fn();
    service.subscribeControl(controlSpy);

    try {
      service.setNativeBridge(rescanSpy);
      expect(service.getStatus().backend).toBe("native");

      // Device snapshot with one open controller and one busy controller
      service.applyNativeDevices([
        { id: "0:nano. slider", name: "nano. slider", opened: true },
        {
          id: "1:MPK Mini",
          name: "MPK Mini",
          opened: false,
          error: "In use by another app (MMSYSERR_ALLOCATED)",
        },
      ]);
      const status = service.getStatus();
      expect(status.connected).toBe(true);
      expect(status.inputs).toHaveLength(2);
      expect(status.permissionError).toContain("MMSYSERR_ALLOCATED");

      // Handles Uint8Array, plain number[], and serialized Buffer { data: number[] }
      service.handleNativePacket("nano. slider", new Uint8Array([0xb0, 7, 127]));
      service.handleNativePacket("nano. slider", [0xb0, 7, 64]);
      service.handleNativePacket("nano. slider", { data: [0xb0, 7, 0] });
      expect(controlSpy).toHaveBeenCalledTimes(3);
      expect(controlSpy.mock.calls[0][0].normalized).toBe(1);
      expect(controlSpy.mock.calls[2][0].normalized).toBe(0);

      // Rescan delegates directly to native stream reconnect
      await service.rescan();
      expect(rescanSpy).toHaveBeenCalledTimes(1);
    } finally {
      service.dispose();
    }
  });
});
