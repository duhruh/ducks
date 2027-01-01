import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import KeyboardRoundedIcon from "@mui/icons-material/KeyboardRounded";
import PianoRoundedIcon from "@mui/icons-material/PianoRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import {
  Box,
  Button,
  ButtonBase,
  Chip,
  FormControl,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Switch,
  Tooltip,
  Typography,
} from "@mui/material";
import { useMemo, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { useMidiLearn } from "../contexts/MidiContext";
import {
  reassignMidiMapping,
  removeHotkeyMapping,
  removeMidiMapping,
  setMidiAdvancedMode,
  setMidiEnabled,
  toggleHotkeyMappingEnabled,
  toggleMidiMappingEnabled,
  updateHotkeyMapping,
  updateMidiMapping,
  upsertMidiMapping,
} from "../reducers/midi";
import {
  formatHotkeyLabel,
  formatMidiControlCode,
  formatMidiEventSummary,
  formatMidiInputFriendly,
  getMidiTargetKey,
  isContinuousMidiTarget,
  midiService,
} from "../services/MidiService";
import {
  selectMidi,
  selectMixer,
  selectSoundboard,
  useAppDispatch,
} from "../store/hooks";
import { DECK_COLORS } from "../theme";
import type { HotkeyMapping, MidiMapping, MidiTarget } from "../types/models";

const GLOBAL_VOICE_ACTIONS: Array<{ target: MidiTarget; shortLabel: string }> = [
  {
    target: { kind: "voice.mute", label: "Home · Mute Voice" },
    shortLabel: "Mute Voice",
  },
  {
    target: { kind: "voice.bypass", label: "Home · Toggle FX Bypass" },
    shortLabel: "Toggle FX Bypass",
  },
  {
    target: { kind: "voice.cyclePreset", label: "Home · Cycle Preset" },
    shortLabel: "Cycle Preset",
  },
];

const COMPACT_SELECT_SX = {
  height: 24,
  fontSize: "0.66rem",
  color: "#f8fafc",
  bgcolor: "#0d203c",
  borderRadius: "6px",
  "& .MuiSelect-select": {
    py: 0.25,
    pl: 0.9,
    pr: "24px !important",
  },
  "& .MuiSelect-icon": {
    right: 4,
    fontSize: 15,
    color: "#94a3b8",
  },
  "& .MuiOutlinedInput-notchedOutline": {
    borderColor: "rgba(147, 197, 253, 0.2)",
  },
  "&:hover .MuiOutlinedInput-notchedOutline": {
    borderColor: "rgba(147, 197, 253, 0.38)",
  },
  "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
    borderColor: DECK_COLORS.blueLight,
    borderWidth: "1px",
  },
} as const;

const MidiPanel = () => {
  const midi = useSelector(selectMidi, shallowEqual);
  const mixer = useSelector(selectMixer, shallowEqual);
  const soundboard = useSelector(selectSoundboard, shallowEqual);
  const dispatch = useAppDispatch();
  const {
    midiMapMode,
    learningTarget,
    learningTargetKey,
    learningAcceptsKeyboard,
    midiStatus,
    closeMidiMapMode,
    startLearnForTarget,
    cancelLearn,
  } = useMidiLearn();

  const [quickTargetKey, setQuickTargetKey] = useState("bus:A1:gain");

  const midiEnabled = midi?.enabled ?? true;
  const advancedMode = midi?.advancedMode ?? false;
  const mappings = midi?.mappings ?? {};
  const hotkeys = midi?.hotkeys ?? {};
  const mappingEntries = Object.entries(mappings);
  const hotkeyEntries = Object.entries(hotkeys);
  const totalBindingCount = mappingEntries.length + hotkeyEntries.length;

  const sequenceCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const hk of Object.values(midi?.hotkeys ?? {})) {
      const seq = hk.binding?.sequence?.toLowerCase();
      if (!seq) continue;
      counts.set(seq, (counts.get(seq) ?? 0) + 1);
    }
    for (const sb of Object.values(soundboard.keyMap ?? {})) {
      const seq = sb.sequence?.toLowerCase();
      if (!seq) continue;
      counts.set(seq, (counts.get(seq) ?? 0) + 1);
    }
    return counts;
  }, [midi?.hotkeys, soundboard.keyMap]);

  const mixerGainTargetOptions = useMemo(() => {
    const inputs = mixer.strips.map((strip) => ({
      key: getMidiTargetKey({ kind: "mixer.strip.gain", stripId: strip.id }),
      group: "Input",
      label: strip.name,
      target: {
        kind: "mixer.strip.gain" as const,
        stripId: strip.id,
        label: strip.name,
      },
    }));
    const outputs = mixer.buses.map((bus) => ({
      key: getMidiTargetKey({ kind: "mixer.bus.gain", busId: bus.id }),
      group: "Output",
      label: `${bus.id} ${bus.name}`,
      target: {
        kind: "mixer.bus.gain" as const,
        busId: bus.id,
        label: `${bus.id} ${bus.name}`,
      },
    }));
    return [...inputs, ...outputs];
  }, [mixer.buses, mixer.strips]);

  const effectiveQuickOption =
    mixerGainTargetOptions.find((o) => o.key === quickTargetKey) ??
    mixerGainTargetOptions[0];

  const resolveTargetLabel = (target: MidiTarget): string => {
    if (target.kind === "mixer.strip.gain") {
      return mixer.strips.find((s) => s.id === target.stripId)?.name ?? target.label ?? "Input";
    }
    if (target.kind === "mixer.strip.mute") {
      const name = mixer.strips.find((s) => s.id === target.stripId)?.name ?? "Input";
      return `${name} · Mute`;
    }
    if (target.kind === "mixer.strip.solo") {
      const name = mixer.strips.find((s) => s.id === target.stripId)?.name ?? "Input";
      return `${name} · Solo`;
    }
    if (target.kind === "mixer.strip.mono") {
      const name = mixer.strips.find((s) => s.id === target.stripId)?.name ?? "Input";
      return `${name} · Mono`;
    }
    if (target.kind === "mixer.strip.fxBypass") {
      const name = mixer.strips.find((s) => s.id === target.stripId)?.name ?? "Input";
      return `${name} · FX Bypass`;
    }
    if (target.kind === "mixer.strip.route") {
      const name = mixer.strips.find((s) => s.id === target.stripId)?.name ?? "Input";
      return `${name} · Send ${target.busId ?? ""}`;
    }
    if (target.kind === "mixer.bus.gain") {
      const bus = mixer.buses.find((b) => b.id === target.busId);
      return bus ? `${bus.id} ${bus.name}` : target.label ?? "Output";
    }
    if (target.kind === "mixer.bus.mute") {
      const bus = mixer.buses.find((b) => b.id === target.busId);
      return bus ? `${bus.id} ${bus.name} · Mute` : target.label ?? "Output · Mute";
    }
    if (target.kind === "soundboard.play") {
      const sound = soundboard.sounds.find((s) => s.uuid === target.soundId);
      const rawName = sound?.name || sound?.path.split(/[\\/]/).pop() || target.label || "Clip";
      return rawName.startsWith("Soundboard") ? rawName : `Sound · ${rawName}`;
    }
    if (target.kind === "voice.mute") {
      return "Home · Mute Voice";
    }
    if (target.kind === "voice.bypass") {
      return "Home · Toggle FX Bypass";
    }
    if (target.kind === "voice.cyclePreset") {
      return "Home · Cycle Preset";
    }
    if (target.kind === "graph.param") {
      return target.label || `${target.graphId ?? "Graph"} · ${target.paramName ?? "Param"}`;
    }
    return target.label ?? "Control";
  };

  if (!midiMapMode) {
    return null;
  }

  const isQuickLearning =
    Boolean(effectiveQuickOption) && learningTargetKey === effectiveQuickOption.key;

  const canQuickAttachLast =
    Boolean(effectiveQuickOption) &&
    Boolean(midiStatus.lastEvent) &&
    midiStatus.lastEvent?.kind !== "note";

  const handleQuickAttachLast = () => {
    const last = midiStatus.lastEvent;
    if (!last || !effectiveQuickOption) return;
    dispatch(
      upsertMidiMapping({
        id: effectiveQuickOption.key,
        deviceName: last.deviceName,
        channel: last.channel,
        kind: last.kind,
        control: last.control,
        target: effectiveQuickOption.target,
        minValue: -60,
        maxValue: 12,
        invert: false,
        enabled: true,
      })
    );
    if (isQuickLearning) {
      cancelLearn();
    }
  };

  const renderHotkeyRow = (key: string, hk: HotkeyMapping) => {
    const isEnabled = hk.enabled !== false;
    const isVoiceAction =
      hk.target.kind === "voice.mute" ||
      hk.target.kind === "voice.bypass" ||
      hk.target.kind === "voice.cyclePreset";
    const targetLabel = resolveTargetLabel(hk.target);
    const mode = hk.triggerMode ?? "toggle";
    const seqLower = hk.binding?.sequence?.toLowerCase() ?? "";
    const isDuplicate = seqLower.length > 0 && (sequenceCounts.get(seqLower) ?? 0) > 1;
    const keyLabel = formatHotkeyLabel(hk.binding) || "Unbound";

    return (
      <Box
        key={`hk-${key}`}
        data-testid={`hotkey-mapping-row-${key}`}
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 0.75,
          px: 1,
          py: 0.45,
          borderRadius: "8px",
          bgcolor: "#09172e",
          border: `1px solid ${
            midiEnabled && isEnabled
              ? "rgba(255, 212, 59, 0.28)"
              : "rgba(148, 163, 184, 0.16)"
          }`,
          opacity: midiEnabled && isEnabled ? 1 : 0.6,
        }}
      >
        <Switch
          size="small"
          checked={isEnabled}
          data-testid={`hotkey-mapping-enable-${key}`}
          onChange={() => dispatch(toggleHotkeyMappingEnabled(key))}
          inputProps={{ "aria-label": `Enable hotkey for ${targetLabel}` }}
          sx={{
            "& .MuiSwitch-switchBase.Mui-checked": { color: DECK_COLORS.yellowLight },
            "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
              backgroundColor: "#f59e0b",
            },
          }}
        />

        <Tooltip title="Click to rebind key combo or MIDI pad">
          <ButtonBase
            onClick={() => startLearnForTarget(hk.target, "trigger")}
            sx={{
              height: 22,
              px: 0.8,
              borderRadius: "5px",
              display: "inline-flex",
              alignItems: "center",
              gap: 0.45,
              fontSize: "0.64rem",
              fontWeight: 800,
              color: DECK_COLORS.yellowLight,
              bgcolor: "rgba(255, 212, 59, 0.12)",
              border: "1px solid rgba(255, 212, 59, 0.35)",
              minWidth: 100,
              justifyContent: "flex-start",
              fontFamily:
                "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
            }}
          >
            <KeyboardRoundedIcon sx={{ fontSize: 12 }} />
            <span>{keyLabel}</span>
          </ButtonBase>
        </Tooltip>

        {isDuplicate && (
          <Tooltip title="This shortcut is also assigned to another action or Soundboard clip">
            <Chip
              size="small"
              label="Duplicate"
              sx={{
                height: 18,
                fontSize: "0.56rem",
                fontWeight: 800,
                color: "#fca5a5",
                bgcolor: "rgba(239, 68, 68, 0.16)",
                border: "1px solid rgba(239, 68, 68, 0.4)",
              }}
            />
          </Tooltip>
        )}

        <Typography
          variant="caption"
          sx={{ color: "#64748b", fontWeight: 700, fontSize: "0.7rem" }}
        >
          →
        </Typography>

        <Typography
          variant="caption"
          sx={{ fontSize: "0.68rem", fontWeight: 700, color: "#bfdbfe" }}
        >
          {targetLabel}
        </Typography>

        {!isVoiceAction && (
          <Box
            data-testid={`hotkey-mapping-mode-${key}`}
            sx={{
              display: "inline-flex",
              borderRadius: "6px",
              overflow: "hidden",
              border: "1px solid rgba(147, 197, 253, 0.22)",
              bgcolor: "#0d203c",
            }}
          >
            <ButtonBase
              onClick={() =>
                dispatch(
                  updateHotkeyMapping({ key, patch: { triggerMode: "toggle" } })
                )
              }
              sx={{
                height: 21,
                px: 0.75,
                fontSize: "0.58rem",
                fontWeight: 800,
                color: mode === "toggle" ? "#071122" : "#94a3b8",
                bgcolor: mode === "toggle" ? DECK_COLORS.yellowLight : "transparent",
              }}
            >
              Toggle
            </ButtonBase>
            <ButtonBase
              onClick={() =>
                dispatch(
                  updateHotkeyMapping({ key, patch: { triggerMode: "hold" } })
                )
              }
              sx={{
                height: 21,
                px: 0.75,
                fontSize: "0.58rem",
                fontWeight: 800,
                color: mode === "hold" ? "#071122" : "#94a3b8",
                bgcolor: mode === "hold" ? "#67e8f9" : "transparent",
                borderLeft: "1px solid rgba(147, 197, 253, 0.16)",
              }}
            >
              Hold
            </ButtonBase>
          </Box>
        )}

        {advancedMode && !isVoiceAction && (
          <Tooltip title="Invert Hold polarity (e.g. Push-to-Talk instead of Push-to-Mute)">
            <ButtonBase
              data-testid={`hotkey-mapping-invert-${key}`}
              onClick={() =>
                dispatch(
                  updateHotkeyMapping({
                    key,
                    patch: { invert: !hk.invert },
                  })
                )
              }
              sx={{
                height: 22,
                px: 0.7,
                borderRadius: "5px",
                fontSize: "0.58rem",
                fontWeight: 800,
                color: hk.invert ? "#071122" : "#94a3b8",
                bgcolor: hk.invert ? DECK_COLORS.yellow : "#102544",
                border: `1px solid ${
                  hk.invert
                    ? DECK_COLORS.yellow
                    : "rgba(147, 197, 253, 0.2)"
                }`,
              }}
            >
              Invert
            </ButtonBase>
          </Tooltip>
        )}

        <IconButton
          size="small"
          data-testid={`hotkey-mapping-delete-${key}`}
          aria-label={`Remove hotkey for ${targetLabel}`}
          onClick={() => {
            if (learningTargetKey === key) {
              cancelLearn();
            }
            dispatch(removeHotkeyMapping(key));
          }}
          sx={{
            width: 22,
            height: 22,
            p: 0,
            ml: "auto",
            borderRadius: "5px",
            color: "#94a3b8",
            bgcolor: "#102544",
            border: "1px solid rgba(147, 197, 253, 0.16)",
            "&:hover": {
              color: DECK_COLORS.red,
              borderColor: "rgba(244, 63, 94, 0.45)",
            },
          }}
        >
          <CloseRoundedIcon sx={{ fontSize: 13 }} />
        </IconButton>
      </Box>
    );
  };

  const renderMappingRow = (key: string, mapping: MidiMapping) => {
    const isEnabled = mapping.enabled !== false;
    const isGain =
      mapping.target.kind === "mixer.strip.gain" ||
      mapping.target.kind === "mixer.bus.gain";
    const isTrigger =
      !isContinuousMidiTarget(mapping.target.kind) || mapping.kind === "note";
    const isSound = mapping.target.kind === "soundboard.play";
    const targetLabel = resolveTargetLabel(mapping.target);
    const mode = mapping.triggerMode ?? "toggle";

    return (
      <Box
        key={key}
        data-testid={`midi-mapping-row-${key}`}
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 0.75,
          px: 1,
          py: 0.45,
          borderRadius: "8px",
          bgcolor: "#09172e",
          border: `1px solid ${
            midiEnabled && isEnabled
              ? "rgba(34, 211, 238, 0.22)"
              : "rgba(148, 163, 184, 0.16)"
          }`,
          opacity: midiEnabled && isEnabled ? 1 : 0.6,
        }}
      >
        <Switch
          size="small"
          checked={isEnabled}
          data-testid={`midi-mapping-enable-${key}`}
          onChange={() => dispatch(toggleMidiMappingEnabled(key))}
          inputProps={{ "aria-label": `Enable MIDI for ${targetLabel}` }}
          sx={{
            "& .MuiSwitch-switchBase.Mui-checked": { color: "#67e8f9" },
            "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
              backgroundColor: "#06b6d4",
            },
          }}
        />

        {/* Friendly hardware name (no CC/channel jargon in Simple mode) */}
        <Typography
          variant="caption"
          sx={{
            fontSize: "0.68rem",
            fontWeight: 700,
            color: "#e2e8f0",
            minWidth: 112,
          }}
        >
          {formatMidiInputFriendly(mapping)}
        </Typography>

        {advancedMode && (
          <>
            <Chip
              size="small"
              label={formatMidiControlCode(mapping)}
              sx={{
                height: 20,
                fontSize: "0.58rem",
                fontWeight: 800,
                color: "#67e8f9",
                bgcolor: "rgba(6, 182, 212, 0.14)",
                border: "1px solid rgba(34, 211, 238, 0.3)",
              }}
            />
            <FormControl size="small" sx={{ minWidth: 80 }}>
              <Select
                value={String(mapping.channel)}
                data-testid={`midi-mapping-channel-${key}`}
                inputProps={{ "aria-label": `MIDI Channel for ${targetLabel}` }}
                onChange={(e) => {
                  dispatch(
                    updateMidiMapping({
                      key,
                      patch: { channel: Number(e.target.value) },
                    })
                  );
                }}
                sx={COMPACT_SELECT_SX}
              >
                <MenuItem value="-1">Ch Any</MenuItem>
                {Array.from({ length: 16 }, (_, idx) => (
                  <MenuItem key={idx} value={String(idx)}>
                    {`Ch ${idx + 1}`}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </>
        )}

        <Typography
          variant="caption"
          sx={{ color: "#64748b", fontWeight: 700, fontSize: "0.7rem" }}
        >
          →
        </Typography>

        {/* Target: editable dropdown for mixer gain faders, clean label for other controls */}
        {isGain ? (
          <FormControl size="small" sx={{ minWidth: 158 }}>
            <Select
              value={key}
              data-testid={`midi-mapping-target-${key}`}
              inputProps={{ "aria-label": `Mixer Channel for ${targetLabel}` }}
              onChange={(e) => {
                const nextOption = mixerGainTargetOptions.find(
                  (o) => o.key === e.target.value
                );
                if (nextOption && nextOption.key !== key) {
                  dispatch(
                    reassignMidiMapping({
                      fromKey: key,
                      toTarget: nextOption.target,
                    })
                  );
                }
              }}
              sx={COMPACT_SELECT_SX}
            >
              {mixerGainTargetOptions.map((opt) => (
                <MenuItem key={opt.key} value={opt.key}>
                  {opt.group}: {opt.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        ) : (
          <Typography
            variant="caption"
            sx={{ fontSize: "0.68rem", fontWeight: 700, color: "#bfdbfe" }}
          >
            {targetLabel}
          </Typography>
        )}

        {/* Trigger behavior: always visible in Simple mode for pads/buttons */}
        {isTrigger && (
          <Box
            sx={{
              display: "inline-flex",
              borderRadius: "6px",
              overflow: "hidden",
              border: "1px solid rgba(147, 197, 253, 0.22)",
              bgcolor: "#0d203c",
            }}
          >
            <ButtonBase
              data-testid={`midi-mapping-mode-toggle-${key}`}
              onClick={() =>
                dispatch(
                  updateMidiMapping({ key, patch: { triggerMode: "toggle" } })
                )
              }
              sx={{
                height: 21,
                px: 0.75,
                fontSize: "0.58rem",
                fontWeight: 800,
                color: mode === "toggle" ? "#071122" : "#94a3b8",
                bgcolor: mode === "toggle" ? "#67e8f9" : "transparent",
              }}
            >
              {isSound ? "Play" : "Toggle"}
            </ButtonBase>
            <ButtonBase
              data-testid={`midi-mapping-mode-hold-${key}`}
              onClick={() =>
                dispatch(
                  updateMidiMapping({ key, patch: { triggerMode: "hold" } })
                )
              }
              sx={{
                height: 21,
                px: 0.75,
                fontSize: "0.58rem",
                fontWeight: 800,
                color: mode === "hold" ? "#071122" : "#94a3b8",
                bgcolor: mode === "hold" ? DECK_COLORS.yellow : "transparent",
                borderLeft: "1px solid rgba(147, 197, 253, 0.16)",
              }}
            >
              Hold
            </ButtonBase>
          </Box>
        )}

        {/* Advanced-only tuning: max dB for mixer faders + Invert */}
        {advancedMode && isGain && (
          <ButtonBase
            data-testid={`midi-mapping-maxdb-${key}`}
            onClick={() =>
              dispatch(
                updateMidiMapping({
                  key,
                  patch: { maxValue: mapping.maxValue > 0 ? 0 : 12 },
                })
              )
            }
            sx={{
              height: 22,
              px: 0.7,
              borderRadius: "5px",
              fontSize: "0.58rem",
              fontWeight: 800,
              color:
                mapping.maxValue > 0 ? DECK_COLORS.yellowLight : "#cbd5e1",
              bgcolor: "#102544",
              border: `1px solid ${
                mapping.maxValue > 0
                  ? "rgba(255, 212, 59, 0.45)"
                  : "rgba(147, 197, 253, 0.2)"
              }`,
            }}
          >
            {mapping.maxValue > 0 ? "+12 dB" : "0 dB"}
          </ButtonBase>
        )}

        {advancedMode && !isSound && (
          <Tooltip
            title={
              isTrigger
                ? "Invert Hold polarity (e.g. Push-to-Talk instead of Push-to-Mute)"
                : "Flip slider/knob direction"
            }
          >
            <ButtonBase
              data-testid={`midi-mapping-invert-${key}`}
              onClick={() =>
                dispatch(
                  updateMidiMapping({
                    key,
                    patch: { invert: !mapping.invert },
                  })
                )
              }
              sx={{
                height: 22,
                px: 0.7,
                borderRadius: "5px",
                fontSize: "0.58rem",
                fontWeight: 800,
                color: mapping.invert ? "#071122" : "#94a3b8",
                bgcolor: mapping.invert ? DECK_COLORS.yellow : "#102544",
                border: `1px solid ${
                  mapping.invert
                    ? DECK_COLORS.yellow
                    : "rgba(147, 197, 253, 0.2)"
                }`,
              }}
            >
              Invert
            </ButtonBase>
          </Tooltip>
        )}

        <IconButton
          size="small"
          data-testid={`midi-mapping-delete-${key}`}
          aria-label={`Remove MIDI binding for ${targetLabel}`}
          onClick={() => {
            if (learningTargetKey === key) {
              cancelLearn();
            }
            dispatch(removeMidiMapping(key));
          }}
          sx={{
            width: 22,
            height: 22,
            p: 0,
            ml: "auto",
            borderRadius: "5px",
            color: "#94a3b8",
            bgcolor: "#102544",
            border: "1px solid rgba(147, 197, 253, 0.16)",
            "&:hover": {
              color: DECK_COLORS.red,
              borderColor: "rgba(244, 63, 94, 0.45)",
            },
          }}
        >
          <CloseRoundedIcon sx={{ fontSize: 13 }} />
        </IconButton>
      </Box>
    );
  };

  return (
    <Box
      sx={{
        px: { xs: 1.5, md: 2 },
        pt: 1.25,
        flexShrink: 0,
      }}
    >
      <Paper
        elevation={0}
        data-testid="global-midi-panel"
        sx={{
          px: 1.75,
          py: 1.1,
          borderRadius: "12px",
          bgcolor: "#0f2445",
          border: `1px solid ${
            midiEnabled
              ? "rgba(34, 211, 238, 0.36)"
              : "rgba(148, 163, 184, 0.26)"
          }`,
          display: "flex",
          flexDirection: "column",
          gap: 0.85,
          backgroundImage: "none",
          boxShadow: "0 8px 24px rgba(4, 14, 30, 0.32)",
        }}
      >
        {/* Row 1: Title, Devices, Rescan, Advanced Toggle, Global On/Off, Close */}
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 0.85,
          }}
        >
          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 0.75 }}>
            <PianoRoundedIcon
              sx={{ fontSize: 16, color: midiEnabled ? "#67e8f9" : "#64748b" }}
            />
            <Typography
              variant="caption"
              sx={{ color: "#f8fafc", fontWeight: 800, fontSize: "0.74rem" }}
            >
              Controls &amp; Hotkeys
            </Typography>
            {midiStatus.inputs.length > 0 ? (
              midiStatus.inputs.map((inp) => {
                const isFailed = inp.opened === false;
                const chip = (
                  <Chip
                    key={inp.id}
                    size="small"
                    label={isFailed ? `${inp.name} · Unavailable` : inp.name}
                    sx={{
                      height: 20,
                      fontSize: "0.62rem",
                      fontWeight: 700,
                      color: isFailed
                        ? DECK_COLORS.yellowLight
                        : midiEnabled
                        ? DECK_COLORS.ledGreen
                        : "#94a3b8",
                      bgcolor: isFailed
                        ? "rgba(245, 158, 11, 0.16)"
                        : midiEnabled
                        ? "rgba(34, 197, 94, 0.14)"
                        : "rgba(100, 116, 139, 0.14)",
                      border: `1px solid ${
                        isFailed
                          ? "rgba(255, 212, 59, 0.48)"
                          : midiEnabled
                          ? "rgba(34, 197, 94, 0.35)"
                          : "rgba(148, 163, 184, 0.25)"
                      }`,
                    }}
                  />
                );
                return isFailed && inp.error ? (
                  <Tooltip key={inp.id} title={inp.error}>
                    {chip}
                  </Tooltip>
                ) : (
                  chip
                );
              })
            ) : (
              <Tooltip title="Keyboard hotkeys work without any extra hardware. Plug in a USB-MIDI controller (e.g. nano. slider or MPK Mini) for faders, knobs, and pads.">
                <Chip
                  size="small"
                  label={
                    midiStatus.permissionError || "Keyboard ready · No USB MIDI"
                  }
                  sx={{
                    height: 20,
                    fontSize: "0.62rem",
                    fontWeight: 700,
                    color: "#bfdbfe",
                    bgcolor: "rgba(59, 130, 246, 0.14)",
                    border: "1px solid rgba(147, 197, 253, 0.28)",
                  }}
                />
              </Tooltip>
            )}
          </Box>

          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 0.75 }}>
            <Button
              size="small"
              variant="outlined"
              data-testid="midi-panel-rescan"
              startIcon={<RefreshRoundedIcon sx={{ fontSize: 13 }} />}
              onClick={() => void midiService.rescan()}
              sx={{
                py: 0.15,
                px: 0.85,
                height: 24,
                fontSize: "0.64rem",
                fontWeight: 700,
                textTransform: "none",
                borderRadius: "6px",
                borderColor: "rgba(147, 197, 253, 0.28)",
                color: "#dbeafe",
              }}
            >
              Rescan
            </Button>
            <ButtonBase
              data-testid="midi-advanced-toggle"
              aria-pressed={advancedMode}
              onClick={() => dispatch(setMidiAdvancedMode(!advancedMode))}
              sx={{
                height: 24,
                px: 0.9,
                borderRadius: "6px",
                fontSize: "0.64rem",
                fontWeight: 700,
                gap: 0.45,
                display: "inline-flex",
                alignItems: "center",
                color: advancedMode ? "#f8fafc" : "#b6cbe6",
                bgcolor: advancedMode
                  ? "rgba(41, 121, 255, 0.28)"
                  : "rgba(16, 37, 68, 0.7)",
                border: `1px solid ${
                  advancedMode
                    ? "rgba(96, 165, 250, 0.6)"
                    : "rgba(147, 197, 253, 0.22)"
                }`,
              }}
            >
              <TuneRoundedIcon sx={{ fontSize: 13 }} />
              Advanced
            </ButtonBase>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.45,
                pl: 0.95,
                pr: 0.35,
                height: 24,
                borderRadius: "999px",
                bgcolor: "#09172e",
                border: `1px solid ${
                  midiEnabled
                    ? "rgba(34, 197, 94, 0.42)"
                    : "rgba(148, 163, 184, 0.25)"
                }`,
              }}
            >
              <Typography
                variant="caption"
                sx={{
                  fontSize: "0.58rem",
                  fontWeight: 800,
                  letterSpacing: "0.05em",
                  color: midiEnabled ? DECK_COLORS.ledGreen : "#94a3b8",
                }}
              >
                {midiEnabled ? "ACTIVE" : "PAUSED"}
              </Typography>
              <Switch
                size="small"
                checked={midiEnabled}
                data-testid="midi-global-enable-switch"
                onChange={(_e, checked) => {
                  dispatch(setMidiEnabled(checked));
                  if (checked) {
                    void midiService.initialize();
                  }
                }}
                inputProps={{ "aria-label": "Enable MIDI Control" }}
                sx={{
                  "& .MuiSwitch-switchBase.Mui-checked": {
                    color: DECK_COLORS.ledGreen,
                  },
                  "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                    backgroundColor: DECK_COLORS.green,
                  },
                }}
              />
            </Box>
            <Typography
              variant="caption"
              sx={{
                color: "#8ca6c9",
                fontSize: "0.62rem",
                whiteSpace: "nowrap",
                px: 0.25,
              }}
            >
              Changes save automatically
            </Typography>
            <Tooltip title="Close Controls panel">
              <IconButton
                size="small"
                data-testid="midi-panel-close"
                aria-label="Close Controls & Hotkeys panel"
                onClick={closeMidiMapMode}
                sx={{
                  width: 24,
                  height: 24,
                  p: 0,
                  borderRadius: "6px",
                  color: "#94a3b8",
                  bgcolor: "rgba(16, 37, 68, 0.7)",
                  border: "1px solid rgba(147, 197, 253, 0.22)",
                  "&:hover": {
                    color: "#f8fafc",
                    bgcolor: "rgba(148, 163, 184, 0.18)",
                    borderColor: "rgba(147, 197, 253, 0.45)",
                  },
                }}
              >
                <CloseRoundedIcon sx={{ fontSize: 15 }} />
              </IconButton>
            </Tooltip>
          </Box>
        </Box>

        {/* Row 2: Friendly prompt + Quick Assign + (Advanced-only) Live Monitor */}
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 0.75,
            pt: 0.75,
            borderTop: "1px solid rgba(147, 197, 253, 0.14)",
          }}
        >
          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 0.75 }}>
            {learningTarget ? (
              <>
                <Typography
                  variant="caption"
                  sx={{
                    color: DECK_COLORS.yellowLight,
                    fontWeight: 700,
                    fontSize: "0.7rem",
                  }}
                >
                  {learningAcceptsKeyboard
                    ? `Listening for ${resolveTargetLabel(
                        learningTarget
                      )} — press a key combo or tap a MIDI pad/button... (Esc to cancel)`
                    : learningTarget.kind === "soundboard.play"
                    ? `Listening for ${resolveTargetLabel(
                        learningTarget
                      )} — tap a MIDI pad/button...`
                    : `Listening for ${resolveTargetLabel(
                        learningTarget
                      )} — move a MIDI slider or knob...`}
                </Typography>
                <Button
                  size="small"
                  variant="text"
                  onClick={cancelLearn}
                  sx={{
                    py: 0,
                    px: 0.65,
                    minWidth: 0,
                    fontSize: "0.66rem",
                    fontWeight: 700,
                    color: "#cbd5e1",
                    textTransform: "none",
                  }}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <>
                <Typography
                  variant="caption"
                  sx={{ color: "#93c5fd", fontWeight: 700, fontSize: "0.68rem" }}
                >
                  Quick attach fader:
                </Typography>
                <FormControl size="small" sx={{ minWidth: 164 }}>
                  <Select
                    value={effectiveQuickOption?.key ?? ""}
                    data-testid="midi-quick-target-select"
                    inputProps={{ "aria-label": "MIDI Target Channel" }}
                    onChange={(e) => setQuickTargetKey(e.target.value)}
                    sx={COMPACT_SELECT_SX}
                  >
                    {mixerGainTargetOptions.map((opt) => (
                      <MenuItem key={opt.key} value={opt.key}>
                        {opt.group}: {opt.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <Button
                  size="small"
                  variant="outlined"
                  data-testid="midi-quick-learn"
                  disabled={!effectiveQuickOption}
                  onClick={() =>
                    effectiveQuickOption &&
                    startLearnForTarget(effectiveQuickOption.target, "continuous")
                  }
                  sx={{
                    height: 24,
                    px: 1,
                    fontSize: "0.64rem",
                    fontWeight: 700,
                    textTransform: "none",
                    borderRadius: "6px",
                    borderColor: "rgba(96, 165, 250, 0.45)",
                    color: "#dbeafe",
                  }}
                >
                  Learn Slider
                </Button>
                {canQuickAttachLast && midiStatus.lastEvent && (
                  <Button
                    size="small"
                    variant="outlined"
                    data-testid="midi-quick-attach-last"
                    onClick={handleQuickAttachLast}
                    sx={{
                      height: 24,
                      px: 1,
                      fontSize: "0.64rem",
                      fontWeight: 700,
                      textTransform: "none",
                      borderRadius: "6px",
                      borderColor: "rgba(34, 211, 238, 0.45)",
                      color: "#67e8f9",
                    }}
                  >
                    {`Attach ${midiStatus.lastEvent.deviceName}`}
                  </Button>
                )}
              </>
            )}
          </Box>

          {advancedMode && midiStatus.lastEvent && (
            <Chip
              size="small"
              data-testid="midi-live-monitor"
              label={`Last: ${formatMidiEventSummary(midiStatus.lastEvent)}`}
              sx={{
                height: 20,
                fontSize: "0.6rem",
                fontWeight: 700,
                color: "#67e8f9",
                bgcolor: "rgba(6, 182, 212, 0.14)",
                border: "1px solid rgba(34, 211, 238, 0.3)",
              }}
            />
          )}
        </Box>

        {/* Global Voice Quick-Bind Row */}
        <Box
          data-testid="controls-voice-actions"
          sx={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 0.65,
            pt: 0.65,
            borderTop: "1px solid rgba(147, 197, 253, 0.14)",
          }}
        >
          <Typography
            variant="caption"
            sx={{ color: "#93c5fd", fontWeight: 700, fontSize: "0.66rem", mr: 0.25 }}
          >
            Global Voice:
          </Typography>
          {GLOBAL_VOICE_ACTIONS.map(({ target, shortLabel }) => {
            const key = getMidiTargetKey(target);
            const isListening = learningTargetKey === key;
            const hk = hotkeys[key];
            const mm = mappings[key];
            const badge = hk
              ? formatHotkeyLabel(hk.binding)
              : mm
              ? advancedMode
                ? formatMidiControlCode(mm)
                : formatMidiInputFriendly(mm)
              : null;
            return (
              <ButtonBase
                key={key}
                data-testid={`controls-quick-${key}`}
                onClick={() => startLearnForTarget(target, "trigger")}
                sx={{
                  height: 23,
                  px: 0.85,
                  borderRadius: "6px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 0.55,
                  fontSize: "0.64rem",
                  fontWeight: 700,
                  color: isListening
                    ? "#071122"
                    : badge
                    ? "#f8fafc"
                    : "#dbeafe",
                  bgcolor: isListening
                    ? DECK_COLORS.yellow
                    : badge
                    ? "rgba(255, 212, 59, 0.12)"
                    : "#102544",
                  border: isListening
                    ? `1px solid ${DECK_COLORS.yellowLight}`
                    : badge
                    ? "1px solid rgba(255, 212, 59, 0.4)"
                    : "1px dashed rgba(34, 211, 238, 0.48)",
                  transition: "all 120ms ease",
                }}
              >
                <span>{isListening ? `Listening: ${shortLabel}...` : shortLabel}</span>
                {!isListening && badge && (
                  <Box
                    component="span"
                    sx={{
                      px: 0.45,
                      py: 0.1,
                      borderRadius: "4px",
                      fontSize: "0.56rem",
                      fontWeight: 800,
                      color: hk ? DECK_COLORS.yellowLight : "#67e8f9",
                      bgcolor: "#09172e",
                      fontFamily:
                        "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                    }}
                  >
                    {badge}
                  </Box>
                )}
              </ButtonBase>
            );
          })}
        </Box>

        {/* Hint for Learn-in-Place */}
        {!learningTarget && totalBindingCount === 0 && (
          <Typography
            variant="caption"
            sx={{ color: "#8ca6c9", fontSize: "0.66rem" }}
          >
            Click a Global Voice action above or any highlighted control on Mixer (faders, Mute, Solo, Mono, Sends, FX) or Patchbay (DSP / VST params) to bind a key or MIDI control. Soundboard clip hotkeys stay right on each clip card.
          </Typography>
        )}

        {/* Active Bindings List */}
        {totalBindingCount > 0 && (
          <Box
            sx={{
              display: "flex",
              flexDirection: "column",
              gap: 0.5,
              maxHeight: 156,
              overflowY: "auto",
              scrollbarGutter: "stable",
              pt: 0.75,
              borderTop: "1px solid rgba(147, 197, 253, 0.14)",
            }}
          >
            {hotkeyEntries.map(([key, hk]) => renderHotkeyRow(key, hk))}
            {mappingEntries.map(([key, mapping]) =>
              renderMappingRow(key, mapping)
            )}
          </Box>
        )}
      </Paper>
    </Box>
  );
};

export default MidiPanel;
