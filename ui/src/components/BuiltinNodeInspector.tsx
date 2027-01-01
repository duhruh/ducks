import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import RestartAltRoundedIcon from "@mui/icons-material/RestartAltRounded";
import {
  Box,
  ButtonBase,
  Chip,
  IconButton,
  Paper,
  Slider,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useEffect, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { useMidiLearn } from "../contexts/MidiContext";
import {
  formatParamValue,
  getBuiltinPluginSpec,
  rawToNormalized,
  type BuiltinParamSpec,
} from "../data/builtinPlugins";
import { removeHotkeyMapping, removeMidiMapping } from "../reducers/midi";
import {
  formatHotkeyLabel,
  formatMidiControlCode,
  formatMidiInputFriendly,
  getMidiTargetKey,
} from "../services/MidiService";
import { services } from "../store";
import { selectMidi, useAppDispatch } from "../store/hooks";
import type { FlowGraphNode, MidiTarget } from "../types/models";

const DYNAMICS_PLUGINS = new Set([
  "Ducks Gate",
  "Ducks Comp",
  "Ducks De-Esser",
  "Ducks Limiter",
]);

export interface BuiltinNodeInspectorProps {
  node: FlowGraphNode;
  isLive: boolean;
  graphId?: string;
  onChangeParameter: (nodeId: string, paramName: string, value: number) => void;
  onClose: () => void;
}

const BuiltinNodeInspector = ({
  node,
  isLive,
  graphId,
  onChangeParameter,
  onClose,
}: BuiltinNodeInspectorProps) => {
  const pluginName = node.data.instance?.name ?? node.data.name ?? "";
  const spec = getBuiltinPluginSpec(pluginName);
  const isDynamics = DYNAMICS_PLUGINS.has(spec?.name ?? pluginName);
  const [gainReductionDb, setGainReductionDb] = useState(0);
  const midi = useSelector(selectMidi, shallowEqual);
  const dispatch = useAppDispatch();
  const { midiMapMode, learningTargetKey, startLearnForTarget, openMidiMapMode } =
    useMidiLearn();

  const renderParamMidiBadge = (
    paramSpec: BuiltinParamSpec,
    filter: "continuous" | "trigger"
  ) => {
    if (!graphId) {
      return null;
    }
    const target: MidiTarget = {
      kind: "graph.param",
      graphId,
      nodeId: node.id,
      paramName: paramSpec.name,
      label: `${spec?.descriptiveName ?? pluginName} · ${paramSpec.name}`,
    };
    const key = getMidiTargetKey(target);
    const mapping = midi?.mappings?.[key];
    const hotkey = filter === "trigger" ? midi?.hotkeys?.[key] : undefined;
    const isLearning = learningTargetKey === key;

    if (!midiMapMode && !mapping && !hotkey) {
      return null;
    }

    const boundLabel = hotkey
      ? formatHotkeyLabel(hotkey.binding)
      : mapping
      ? midi?.advancedMode
        ? formatMidiControlCode(mapping)
        : "MIDI"
      : "Bind";

    const tooltipTitle = hotkey
      ? `Hotkey: ${formatHotkeyLabel(hotkey.binding)}`
      : mapping
      ? `${formatMidiInputFriendly(mapping)} (${formatMidiControlCode(mapping)})`
      : filter === "trigger"
      ? `Assign hotkey or MIDI pad/button to ${paramSpec.name}`
      : `Assign MIDI knob/slider to ${paramSpec.name}`;

    return (
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.3, flexShrink: 0 }}>
        <Tooltip title={tooltipTitle}>
          <ButtonBase
            data-testid={`midi-bind-${key}`}
            onClick={() =>
              midiMapMode
                ? startLearnForTarget(target, filter)
                : openMidiMapMode()
            }
            sx={{
              height: 17,
              px: 0.55,
              borderRadius: "4px",
              fontSize: "0.54rem",
              fontWeight: 800,
              color: isLearning
                ? "#071122"
                : hotkey
                ? "#ffd43b"
                : mapping
                ? "#67e8f9"
                : "#93c5fd",
              bgcolor: isLearning
                ? "#ffd43b"
                : hotkey
                ? "rgba(255, 212, 59, 0.14)"
                : mapping
                ? "rgba(6, 182, 212, 0.16)"
                : "rgba(41, 121, 255, 0.16)",
              border: isLearning
                ? "1px solid #ffea70"
                : hotkey
                ? "1px solid rgba(255, 212, 59, 0.4)"
                : mapping
                ? "1px solid rgba(34, 211, 238, 0.4)"
                : "1px dashed rgba(96, 165, 250, 0.55)",
            }}
          >
            {isLearning
              ? filter === "trigger"
                ? "Press / Tap..."
                : "Move..."
              : boundLabel}
          </ButtonBase>
        </Tooltip>
        {midiMapMode && (mapping || hotkey) && (
          <IconButton
            size="small"
            aria-label={`Clear binding for ${paramSpec.name}`}
            onClick={() => {
              if (hotkey) dispatch(removeHotkeyMapping(key));
              if (mapping) dispatch(removeMidiMapping(key));
            }}
            sx={{
              width: 17,
              height: 17,
              p: 0,
              color: "#94a3b8",
              "&:hover": { color: "#f43f5e" },
            }}
          >
            <CloseRoundedIcon sx={{ fontSize: 11 }} />
          </IconButton>
        )}
      </Box>
    );
  };

  useEffect(() => {
    if (!isLive || !graphId || !isDynamics) {
      setGainReductionDb(0);
      return;
    }

    let cancelled = false;
    const poll = async () => {
      try {
        const res = await services.audio.GetNodeMeters({ graphId });
        if (cancelled) {
          return;
        }
        const match = res?.nodes?.find((m) => m.nodeId === node.id);
        if (match && Number.isFinite(match.gainReductionDb)) {
          const normalizedGr =
            match.gainReductionDb > 0
              ? -match.gainReductionDb
              : match.gainReductionDb;
          setGainReductionDb(Math.max(-24, Math.min(0, normalizedGr)));
        }
      } catch {
        // Swallow polling errors cleanly while engine transitions
      }
    };

    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 80);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isLive, graphId, isDynamics, node.id]);

  if (!spec) {
    return null;
  }

  const grPercent = Math.max(0, Math.min(100, (Math.abs(gainReductionDb) / 24) * 100));

  const paramValueMap = new Map<string, number>();
  for (const param of node.data.instance?.parameters ?? []) {
    paramValueMap.set(param.name, param.value);
  }

  const getValue = (paramSpec: BuiltinParamSpec): number => {
    const existing = paramValueMap.get(paramSpec.name);
    if (typeof existing === "number" && Number.isFinite(existing)) {
      return existing;
    }
    return rawToNormalized(paramSpec, paramSpec.defaultValue);
  };

  const handleResetDefaults = () => {
    for (const paramSpec of spec.parameters) {
      onChangeParameter(
        node.id,
        paramSpec.name,
        rawToNormalized(paramSpec, paramSpec.defaultValue)
      );
    }
  };

  return (
    <Paper
      data-testid="builtin-node-inspector"
      elevation={0}
      sx={{
        width: 300,
        flexShrink: 0,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        bgcolor: "#1d3f73",
        border: "1px solid rgba(255, 212, 59, 0.3)",
        borderRadius: "10px",
        overflow: "hidden",
        boxShadow: "0 8px 24px rgba(4, 14, 30, 0.45)",
        backgroundImage: "none",
      }}
    >
      {/* Header */}
      <Box
        sx={{
          px: 1.75,
          py: 1.5,
          borderBottom: "1px solid rgba(147, 197, 253, 0.16)",
          background:
            "linear-gradient(180deg, rgba(255, 212, 59, 0.08) 0%, rgba(255, 212, 59, 0) 100%)",
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            mb: 0.75,
          }}
        >
          <Chip
            size="small"
            label="DUCKS DSP"
            sx={{
              height: 18,
              fontSize: "0.6rem",
              fontWeight: 800,
              letterSpacing: "0.08em",
              color: "#ffd43b",
              bgcolor: alpha("#ffd43b", 0.14),
              border: `1px solid ${alpha("#ffd43b", 0.35)}`,
              "& .MuiChip-label": { px: 0.75 },
            }}
          />
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            <Tooltip title="Reset defaults">
              <IconButton
                size="small"
                aria-label="reset defaults"
                data-testid="inspector-reset-button"
                onClick={handleResetDefaults}
                sx={{
                  color: "#b6cbe6",
                  p: 0.45,
                  "&:hover": { color: "#ffd43b" },
                }}
              >
                <RestartAltRoundedIcon sx={{ fontSize: 17 }} />
              </IconButton>
            </Tooltip>
            <Tooltip title="Back to Plugin Rack">
              <IconButton
                size="small"
                aria-label="close inspector"
                data-testid="inspector-close-button"
                onClick={onClose}
                sx={{
                  color: "#94a3b8",
                  p: 0.45,
                  "&:hover": { color: "#f8fafc" },
                }}
              >
                <CloseRoundedIcon sx={{ fontSize: 17 }} />
              </IconButton>
            </Tooltip>
          </Box>
        </Box>

        <Typography
          variant="subtitle1"
          sx={{ fontWeight: 800, color: "#f8fafc", lineHeight: 1.2, mb: 0.35 }}
        >
          {spec.descriptiveName}
        </Typography>
        <Typography variant="caption" sx={{ color: "#b6cbe6", display: "block" }}>
          {spec.tagline}
        </Typography>
      </Box>

      {/* Gain Reduction Meter (dynamics nodes only) */}
      {isDynamics && isLive && graphId && (
        <Box
          data-testid="inspector-gr-meter"
          sx={{
            px: 1.75,
            py: 1,
            borderBottom: "1px solid rgba(147, 197, 253, 0.14)",
            bgcolor: "#102544",
            display: "flex",
            flexDirection: "column",
            gap: 0.5,
          }}
        >
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Typography
              variant="caption"
              sx={{
                fontSize: "0.66rem",
                fontWeight: 700,
                letterSpacing: "0.06em",
                color: "#94a3b8",
              }}
            >
              GAIN REDUCTION
            </Typography>
            <Typography
              className="font-mono"
              data-testid="inspector-gr-readout"
              sx={{
                fontSize: "0.72rem",
                fontWeight: 700,
                color: Math.abs(gainReductionDb) > 0.2 ? "#fb7185" : "#cbd5e1",
              }}
            >
              {gainReductionDb < -0.05 ? `${gainReductionDb.toFixed(1)} dB` : "0.0 dB"}
            </Typography>
          </Box>
          <Box
            sx={{
              height: 6,
              width: "100%",
              borderRadius: "999px",
              bgcolor: "#071122",
              overflow: "hidden",
              display: "flex",
              justifyContent: "flex-end",
              border: "1px solid rgba(148, 163, 184, 0.16)",
            }}
          >
            <Box
              data-testid="inspector-gr-bar"
              sx={{
                height: "100%",
                width: `${grPercent}%`,
                borderRadius: "999px",
                background:
                  "linear-gradient(90deg, #f43f5e 0%, #f59e0b 60%, #ffd43b 100%)",
                transition: "width 70ms linear",
              }}
            />
          </Box>
        </Box>
      )}

      {/* Parameter Controls */}
      <Box
        sx={{
          flexGrow: 1,
          overflowY: "auto",
          scrollbarGutter: "stable",
          p: 1.75,
          display: "flex",
          flexDirection: "column",
          gap: 2,
        }}
      >
        {spec.parameters.map((paramSpec) => {
          const normalized = getValue(paramSpec);
          const defaultNormalized = rawToNormalized(paramSpec, paramSpec.defaultValue);

          if (paramSpec.kind === "bool") {
            const checked = normalized >= 0.5;
            return (
              <Box
                key={paramSpec.name}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  px: 1.25,
                  py: 0.75,
                  borderRadius: "8px",
                  bgcolor: "#122a4d",
                  border: "1px solid rgba(147, 197, 253, 0.14)",
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0 }}>
                  <Typography
                    variant="body2"
                    sx={{ fontWeight: 600, color: "#e2e8f0", fontSize: "0.82rem" }}
                  >
                    {paramSpec.name}
                  </Typography>
                  {renderParamMidiBadge(paramSpec, "trigger")}
                </Box>
                <Switch
                  size="small"
                  checked={checked}
                  inputProps={{ "aria-label": paramSpec.name }}
                  onChange={(_e, nextChecked) =>
                    onChangeParameter(node.id, paramSpec.name, nextChecked ? 1 : 0)
                  }
                  sx={{
                    "& .MuiSwitch-switchBase.Mui-checked": {
                      color: "#ffd43b",
                    },
                    "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                      backgroundColor: "#f59e0b",
                    },
                  }}
                />
              </Box>
            );
          }

          if (paramSpec.kind === "choice" && paramSpec.choices) {
            const count = paramSpec.choices.length;
            const currentIndex = Math.round(normalized * (count - 1));
            return (
              <Box key={paramSpec.name}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    color: "#cbd5e1",
                    display: "block",
                    mb: 0.75,
                    letterSpacing: "0.04em",
                  }}
                >
                  {paramSpec.name}
                </Typography>
                <ToggleButtonGroup
                  fullWidth
                  exclusive
                  size="small"
                  value={currentIndex}
                  onChange={(_e, nextIdx: number | null) => {
                    if (nextIdx !== null) {
                      onChangeParameter(
                        node.id,
                        paramSpec.name,
                        count > 1 ? nextIdx / (count - 1) : 0
                      );
                    }
                  }}
                  sx={{
                    bgcolor: "#102544",
                    borderRadius: "8px",
                    "& .MuiToggleButton-root": {
                      textTransform: "none",
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      color: "#94a3b8",
                      borderColor: "rgba(147, 197, 253, 0.16)",
                      py: 0.6,
                      px: 0.75,
                      "&.Mui-selected": {
                        color: "#071122",
                        bgcolor: "#ffd43b",
                        "&:hover": { bgcolor: "#ffea70" },
                      },
                    },
                  }}
                >
                  {paramSpec.choices.map((label, idx) => (
                    <ToggleButton key={label} value={idx}>
                      {label}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
                {paramSpec.description && (
                  <Typography
                    variant="caption"
                    sx={{ color: "#94a3b8", display: "block", mt: 0.6, fontSize: "0.68rem" }}
                  >
                    {paramSpec.description}
                  </Typography>
                )}
              </Box>
            );
          }

          return (
            <Box key={paramSpec.name}>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  mb: 0.25,
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.6, minWidth: 0 }}>
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 700,
                      color: "#cbd5e1",
                      letterSpacing: "0.03em",
                    }}
                  >
                    {paramSpec.name}
                  </Typography>
                  {renderParamMidiBadge(paramSpec, "continuous")}
                </Box>
                <Typography
                  className="font-mono"
                  sx={{
                    fontSize: "0.74rem",
                    fontWeight: 700,
                    color: "#ffd43b",
                  }}
                >
                  {formatParamValue(paramSpec, normalized)}
                </Typography>
              </Box>
              <Slider
                size="small"
                min={0}
                max={1}
                step={0.002}
                value={normalized}
                aria-label={paramSpec.name}
                onDoubleClick={() =>
                  onChangeParameter(node.id, paramSpec.name, defaultNormalized)
                }
                onChange={(_e, val) => {
                  const num = Array.isArray(val) ? val[0] : val;
                  onChangeParameter(node.id, paramSpec.name, num);
                }}
                sx={{
                  color: "#ffd43b",
                  py: 0.75,
                  "& .MuiSlider-rail": {
                    bgcolor: "#071122",
                    opacity: 1,
                  },
                  "& .MuiSlider-track": {
                    border: "none",
                  },
                  "& .MuiSlider-thumb": {
                    width: 14,
                    height: 14,
                    bgcolor: "#ffd43b",
                    border: "2px solid #071122",
                  },
                }}
              />
            </Box>
          );
        })}
      </Box>

      {/* Footer status */}
      <Box
        sx={{
          px: 1.75,
          py: 1,
          borderTop: "1px solid rgba(147, 197, 253, 0.14)",
          bgcolor: "#102544",
        }}
      >
        <Typography
          variant="caption"
          sx={{
            color: isLive ? "#4ade80" : "#94a3b8",
            fontSize: "0.68rem",
            fontWeight: 600,
          }}
        >
          {isLive
            ? "Live — adjusting audio engine in real time"
            : "Edits saved to patch — press Go Live to hear live"}
        </Typography>
      </Box>
    </Paper>
  );
};

export default BuiltinNodeInspector;
