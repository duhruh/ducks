import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import {
  Box,
  Button,
  ButtonBase,
  Chip,
  IconButton,
  InputAdornment,
  Paper,
  Slider,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useMemo, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { useMidiLearn } from "../contexts/MidiContext";
import { removeMidiMapping } from "../reducers/midi";
import {
  formatMidiControlCode,
  formatMidiInputFriendly,
  getMidiTargetKey,
} from "../services/MidiService";
import { selectMidi, useAppDispatch } from "../store/hooks";
import { DECK_COLORS } from "../theme";
import type { FlowGraphNode, MidiTarget } from "../types/models";

export interface PluginParamInspectorProps {
  node: FlowGraphNode;
  graphId: string;
  isLive: boolean;
  onChangeParameter: (nodeId: string, paramName: string, value: number) => void;
  onOpenNativeEditor?: (nodeId: string) => void;
  onClose: () => void;
}

const PluginParamInspector = ({
  node,
  graphId,
  isLive,
  onChangeParameter,
  onOpenNativeEditor,
  onClose,
}: PluginParamInspectorProps) => {
  const midi = useSelector(selectMidi, shallowEqual);
  const dispatch = useAppDispatch();
  const { midiMapMode, learningTargetKey, startLearnForTarget, openMidiMapMode } =
    useMidiLearn();
  const [query, setQuery] = useState("");

  const pluginTitle =
    node.data.instance?.descriptiveName ?? node.data.name ?? "Plugin";
  const allParams = useMemo(
    () => node.data.instance?.parameters ?? [],
    [node.data.instance?.parameters]
  );

  const filteredParams = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allParams;
    return allParams.filter((p) => p.name.toLowerCase().includes(q));
  }, [allParams, query]);

  return (
    <Paper
      data-testid="plugin-param-inspector"
      elevation={0}
      sx={{
        width: 300,
        flexShrink: 0,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        bgcolor: "#1d3f73",
        border: `1px solid ${DECK_COLORS.border}`,
        borderRadius: "10px",
        overflow: "hidden",
        boxShadow: "0 8px 24px rgba(4, 14, 30, 0.45)",
        backgroundImage: "none",
      }}
    >
      <Box
        sx={{
          px: 1.75,
          py: 1.25,
          borderBottom: "1px solid rgba(147, 197, 253, 0.16)",
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            mb: 0.65,
          }}
        >
          <Chip
            size="small"
            label={node.data.instance?.pluginFormatName?.toUpperCase() || "VST3"}
            sx={{
              height: 18,
              fontSize: "0.58rem",
              fontWeight: 800,
              letterSpacing: "0.08em",
              color: "#67e8f9",
              bgcolor: "rgba(6, 182, 212, 0.14)",
              border: "1px solid rgba(34, 211, 238, 0.35)",
              "& .MuiChip-label": { px: 0.7 },
            }}
          />
          <IconButton
            size="small"
            aria-label="close plugin inspector"
            onClick={onClose}
            sx={{ color: "#94a3b8", p: 0.4, "&:hover": { color: "#f8fafc" } }}
          >
            <CloseRoundedIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Box>

        <Typography
          variant="subtitle1"
          noWrap
          sx={{ fontWeight: 800, color: "#f8fafc", lineHeight: 1.2, mb: 0.75 }}
        >
          {pluginTitle}
        </Typography>

        {onOpenNativeEditor && (
          <Button
            size="small"
            fullWidth
            variant="outlined"
            startIcon={<OpenInNewRoundedIcon sx={{ fontSize: 14 }} />}
            onClick={() => onOpenNativeEditor(node.id)}
            sx={{
              mb: 0.85,
              textTransform: "none",
              fontSize: "0.72rem",
              fontWeight: 700,
              borderRadius: "7px",
              borderColor: "rgba(255, 212, 59, 0.38)",
              color: DECK_COLORS.yellowLight,
            }}
          >
            Open Plugin Window
          </Button>
        )}

        <TextField
          fullWidth
          size="small"
          placeholder={`Filter ${allParams.length} parameters...`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchRoundedIcon sx={{ fontSize: 15, color: "#64748b" }} />
              </InputAdornment>
            ),
          }}
          sx={{
            "& .MuiOutlinedInput-root": {
              bgcolor: "#102544",
              fontSize: "0.74rem",
              borderRadius: "7px",
            },
          }}
        />
      </Box>

      <Box
        sx={{
          flexGrow: 1,
          overflowY: "auto",
          scrollbarGutter: "stable",
          p: 1.5,
          display: "flex",
          flexDirection: "column",
          gap: 1.25,
        }}
      >
        {filteredParams.length === 0 ? (
          <Typography
            variant="caption"
            sx={{ color: "#94a3b8", textAlign: "center", py: 3 }}
          >
            {allParams.length === 0
              ? "No automatable parameters exposed yet. Load the graph live to scan plugin parameters."
              : "No parameters match your filter."}
          </Typography>
        ) : (
          filteredParams.slice(0, 80).map((param) => {
            const target: MidiTarget = {
              kind: "graph.param",
              graphId,
              nodeId: node.id,
              paramName: param.name,
              label: `${pluginTitle} · ${param.name}`,
            };
            const targetKey = getMidiTargetKey(target);
            const mapping = midi?.mappings?.[targetKey];
            const isLearning = learningTargetKey === targetKey;
            const value =
              typeof param.value === "number" && Number.isFinite(param.value)
                ? param.value
                : 0;

            return (
              <Box key={param.name}>
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 0.5,
                    mb: 0.25,
                  }}
                >
                  <Typography
                    variant="caption"
                    noWrap
                    sx={{ fontWeight: 700, color: "#cbd5e1", flexGrow: 1 }}
                  >
                    {param.name}
                  </Typography>
                  {(midiMapMode || mapping) && (
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.35, flexShrink: 0 }}>
                      <Tooltip
                        title={
                          mapping
                            ? `${formatMidiInputFriendly(mapping)} (${formatMidiControlCode(mapping)})`
                            : `Assign MIDI knob/slider to ${param.name}`
                        }
                      >
                        <ButtonBase
                          data-testid={`midi-bind-${targetKey}`}
                          onClick={() =>
                            midiMapMode
                              ? startLearnForTarget(target, "continuous")
                              : openMidiMapMode()
                          }
                          sx={{
                            height: 17,
                            px: 0.6,
                            borderRadius: "4px",
                            fontSize: "0.55rem",
                            fontWeight: 800,
                            color: isLearning
                              ? "#071122"
                              : mapping
                              ? "#67e8f9"
                              : "#93c5fd",
                            bgcolor: isLearning
                              ? DECK_COLORS.yellow
                              : mapping
                              ? "rgba(6, 182, 212, 0.16)"
                              : "rgba(41, 121, 255, 0.16)",
                            border: isLearning
                              ? `1px solid ${DECK_COLORS.yellowLight}`
                              : mapping
                              ? "1px solid rgba(34, 211, 238, 0.4)"
                              : "1px dashed rgba(96, 165, 250, 0.55)",
                          }}
                        >
                          {isLearning
                            ? "Move..."
                            : mapping
                            ? midi?.advancedMode
                              ? formatMidiControlCode(mapping)
                              : "MIDI"
                            : "Bind"}
                        </ButtonBase>
                      </Tooltip>
                      {midiMapMode && mapping && (
                        <IconButton
                          size="small"
                          aria-label={`Clear MIDI for ${param.name}`}
                          onClick={() => dispatch(removeMidiMapping(targetKey))}
                          sx={{
                            width: 17,
                            height: 17,
                            p: 0,
                            color: "#94a3b8",
                            "&:hover": { color: DECK_COLORS.red },
                          }}
                        >
                          <CloseRoundedIcon sx={{ fontSize: 11 }} />
                        </IconButton>
                      )}
                    </Box>
                  )}
                  <Typography
                    className="font-mono"
                    sx={{
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      color: DECK_COLORS.yellow,
                      flexShrink: 0,
                    }}
                  >
                    {Math.round(value * 100)}%
                  </Typography>
                </Box>
                <Slider
                  size="small"
                  min={0}
                  max={1}
                  step={0.005}
                  value={Math.min(1, Math.max(0, value))}
                  aria-label={param.name}
                  onChange={(_e, next) => {
                    const num = Array.isArray(next) ? next[0] : next;
                    onChangeParameter(node.id, param.name, num);
                  }}
                  sx={{
                    color: "#ffd43b",
                    py: 0.5,
                    "& .MuiSlider-rail": { bgcolor: "#071122", opacity: 1 },
                    "& .MuiSlider-track": { border: "none" },
                    "& .MuiSlider-thumb": {
                      width: 12,
                      height: 12,
                      bgcolor: "#ffd43b",
                      border: "2px solid #071122",
                    },
                  }}
                />
              </Box>
            );
          })
        )}
      </Box>

      <Box
        sx={{
          px: 1.5,
          py: 0.85,
          borderTop: "1px solid rgba(147, 197, 253, 0.14)",
          bgcolor: "#102544",
        }}
      >
        <Typography
          variant="caption"
          sx={{
            color: isLive ? "#4ade80" : "#94a3b8",
            fontSize: "0.66rem",
            fontWeight: 600,
          }}
        >
          {isLive
            ? "Live — adjusting plugin parameters in real time"
            : "Saved to patch — start engine to hear live"}
        </Typography>
      </Box>
    </Paper>
  );
};

export default PluginParamInspector;
