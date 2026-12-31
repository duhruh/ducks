import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { formatKeySequence } from "../components/soundboard/utils";
import { cloneKeyboardEvent } from "../core/utils";
import { upsertHotkeyMapping, upsertMidiMapping } from "../reducers/midi";
import {
  getMidiTargetKey,
  isContinuousMidiTarget,
  midiService,
  type MidiLearnFilter,
  type MidiServiceStatus,
} from "../services/MidiService";
import { useAppDispatch } from "../store/hooks";
import type { MidiTarget, SerializedKeyEvent } from "../types/models";

const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta"]);

let activeLearnListening = false;

export function isControlLearnListening(): boolean {
  return activeLearnListening;
}

function buildSynthesizedModifier(
  key: "Control" | "Alt" | "Shift" | "Meta"
): SerializedKeyEvent {
  const codeMap: Record<typeof key, { code: string; keyCode: number }> = {
    Control: { code: "ControlLeft", keyCode: 17 },
    Alt: { code: "AltLeft", keyCode: 18 },
    Shift: { code: "ShiftLeft", keyCode: 16 },
    Meta: { code: "MetaLeft", keyCode: 91 },
  };
  const info = codeMap[key];
  return {
    key,
    code: info.code,
    altKey: key === "Alt",
    ctrlKey: key === "Control",
    metaKey: key === "Meta",
    shiftKey: key === "Shift",
    charCode: 0,
    keyCode: info.keyCode,
    which: info.keyCode,
  };
}

export interface MidiLearnContextValue {
  midiMapMode: boolean;
  learningTarget: MidiTarget | null;
  learningTargetKey: string | null;
  learningAcceptsKeyboard: boolean;
  midiStatus: MidiServiceStatus;
  toggleMidiMapMode: () => void;
  openMidiMapMode: () => void;
  closeMidiMapMode: () => void;
  startLearnForTarget: (target: MidiTarget, filter?: MidiLearnFilter) => void;
  cancelLearn: () => void;
}

const NOOP_CONTEXT: MidiLearnContextValue = {
  midiMapMode: false,
  learningTarget: null,
  learningTargetKey: null,
  learningAcceptsKeyboard: false,
  midiStatus: midiService.getStatus(),
  toggleMidiMapMode: () => {},
  openMidiMapMode: () => {},
  closeMidiMapMode: () => {},
  startLearnForTarget: () => {},
  cancelLearn: () => {},
};

const MidiContext = createContext<MidiLearnContextValue>(NOOP_CONTEXT);

export const MidiProvider = ({ children }: { children: ReactNode }) => {
  const dispatch = useAppDispatch();
  const [midiMapMode, setMidiMapMode] = useState(false);
  const [learningTarget, setLearningTarget] = useState<MidiTarget | null>(null);
  const [learningAcceptsKeyboard, setLearningAcceptsKeyboard] = useState(false);
  const [midiStatus, setMidiStatus] = useState<MidiServiceStatus>(() =>
    midiService.getStatus()
  );

  useEffect(() => {
    const unsubscribe = midiService.subscribeStatus(setMidiStatus);
    return () => {
      unsubscribe();
      midiService.cancelLearn();
      activeLearnListening = false;
    };
  }, []);

  const learningTargetKey = useMemo(
    () => (learningTarget ? getMidiTargetKey(learningTarget) : null),
    [learningTarget]
  );

  const cancelLearn = useCallback(() => {
    activeLearnListening = false;
    midiService.cancelLearn();
    setLearningTarget(null);
    setLearningAcceptsKeyboard(false);
  }, []);

  const openMidiMapMode = useCallback(() => {
    setMidiMapMode(true);
    void midiService.initialize();
  }, []);

  const closeMidiMapMode = useCallback(() => {
    activeLearnListening = false;
    midiService.cancelLearn();
    setLearningTarget(null);
    setLearningAcceptsKeyboard(false);
    setMidiMapMode(false);
  }, []);

  const toggleMidiMapMode = useCallback(() => {
    setMidiMapMode((prev) => {
      const next = !prev;
      if (next) {
        void midiService.initialize();
      } else {
        activeLearnListening = false;
        midiService.cancelLearn();
        setLearningTarget(null);
        setLearningAcceptsKeyboard(false);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!learningTarget || !learningAcceptsKeyboard) {
      return;
    }

    const target = learningTarget;
    const targetKey = getMidiTargetKey(target);
    const heldModifiers = new Map<string, SerializedKeyEvent>();

    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      if (event.repeat) {
        return;
      }

      if (event.key === "Escape") {
        cancelLearn();
        return;
      }

      const serialized = cloneKeyboardEvent(event);
      if (MODIFIER_KEYS.has(event.key)) {
        heldModifiers.set(event.code, serialized);
        return;
      }

      const events: SerializedKeyEvent[] = [];
      const hasModifierKey = (mod: "Control" | "Alt" | "Shift" | "Meta") =>
        events.some((e) => e.key === mod);

      for (const modEvent of heldModifiers.values()) {
        events.push(modEvent);
      }
      if (event.ctrlKey && !hasModifierKey("Control")) {
        events.push(buildSynthesizedModifier("Control"));
      }
      if (event.altKey && !hasModifierKey("Alt")) {
        events.push(buildSynthesizedModifier("Alt"));
      }
      if (event.shiftKey && !hasModifierKey("Shift")) {
        events.push(buildSynthesizedModifier("Shift"));
      }
      if (event.metaKey && !hasModifierKey("Meta")) {
        events.push(buildSynthesizedModifier("Meta"));
      }

      events.push(serialized);
      const sequence = formatKeySequence(events);
      if (!sequence) {
        return;
      }

      dispatch(
        upsertHotkeyMapping({
          id: targetKey,
          binding: {
            name: target.label ?? targetKey,
            sequence,
            events,
          },
          target,
          triggerMode: "toggle",
          invert: false,
          enabled: true,
        })
      );
      activeLearnListening = false;
      midiService.cancelLearn();
      setLearningTarget(null);
      setLearningAcceptsKeyboard(false);
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (MODIFIER_KEYS.has(event.key)) {
        heldModifiers.delete(event.code);
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [learningTarget, learningAcceptsKeyboard, cancelLearn, dispatch]);

  const startLearnForTarget = useCallback(
    (target: MidiTarget, filter?: MidiLearnFilter) => {
      const targetKey = getMidiTargetKey(target);
      if (learningTarget && getMidiTargetKey(learningTarget) === targetKey) {
        activeLearnListening = false;
        midiService.cancelLearn();
        setLearningTarget(null);
        setLearningAcceptsKeyboard(false);
        return;
      }

      const resolvedFilter: MidiLearnFilter =
        filter ?? (isContinuousMidiTarget(target.kind) ? "continuous" : "trigger");
      const acceptsKeyboard =
        resolvedFilter === "trigger" && target.kind !== "soundboard.play";

      void midiService.initialize();
      activeLearnListening = true;
      setMidiMapMode(true);
      setLearningTarget(target);
      setLearningAcceptsKeyboard(acceptsKeyboard);
      midiService.startLearn((captured) => {
        const isGain =
          target.kind === "mixer.strip.gain" || target.kind === "mixer.bus.gain";
        const isContinuous = isContinuousMidiTarget(target.kind);
        dispatch(
          upsertMidiMapping({
            id: targetKey,
            deviceName: captured.deviceName,
            channel: captured.channel,
            kind: captured.kind,
            control: captured.control,
            target,
            minValue: isGain ? -60 : 0,
            maxValue: isGain ? 12 : 1,
            invert: false,
            triggerMode:
              !isContinuous || captured.kind === "note" ? "toggle" : undefined,
            enabled: true,
          })
        );
        activeLearnListening = false;
        setLearningTarget(null);
        setLearningAcceptsKeyboard(false);
      }, resolvedFilter);
    },
    [dispatch, learningTarget]
  );

  const value = useMemo<MidiLearnContextValue>(
    () => ({
      midiMapMode,
      learningTarget,
      learningTargetKey,
      learningAcceptsKeyboard,
      midiStatus,
      toggleMidiMapMode,
      openMidiMapMode,
      closeMidiMapMode,
      startLearnForTarget,
      cancelLearn,
    }),
    [
      midiMapMode,
      learningTarget,
      learningTargetKey,
      learningAcceptsKeyboard,
      midiStatus,
      toggleMidiMapMode,
      openMidiMapMode,
      closeMidiMapMode,
      startLearnForTarget,
      cancelLearn,
    ]
  );

  return <MidiContext.Provider value={value}>{children}</MidiContext.Provider>;
};

export function useMidiLearn(): MidiLearnContextValue {
  return useContext(MidiContext);
}
