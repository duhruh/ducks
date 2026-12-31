import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import DeviceHubRoundedIcon from "@mui/icons-material/DeviceHubRounded";
import GraphicEqRoundedIcon from "@mui/icons-material/GraphicEqRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import SpeakerRoundedIcon from "@mui/icons-material/SpeakerRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import VolumeOffRoundedIcon from "@mui/icons-material/VolumeOffRounded";
import VolumeUpRoundedIcon from "@mui/icons-material/VolumeUpRounded";
import WorkspacesRoundedIcon from "@mui/icons-material/WorkspacesRounded";
import {
  Box,
  Button,
  Chip,
  IconButton,
  InputAdornment,
  Paper,
  Slider,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha, styled } from "@mui/material/styles";
import { useMemo, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { protoToGraph } from "../components/graph/types";
import MicCheckCard from "../components/MicCheckCard";
import SpectrumAnalyzer from "../components/SpectrumAnalyzer";
import {
  formatBuiltinParamValue,
  getBuiltinPluginSpec,
  isBuiltinDucksPlugin,
  rawToNormalized,
} from "../data/builtinPlugins";
import { STARTER_PRESETS, type StarterPreset } from "../data/starterPresets";
import {
  createAndEnable,
  deleteSavedGraph,
  fetchGraphs,
  setCurrentlyRunningGraph,
  stopGraph,
  updateSavedGraphNodeParameter,
  upsertSavedGraph,
} from "../reducers/dashboard";
import { setMasterGain } from "../reducers/ducks";
import { newGraph, setEditGraph, setOwnedGraphName } from "../reducers/graph";
import { setSpectrumTapSource, updateMixerStrip } from "../reducers/mixer";
import { services } from "../store";
import {
  selectAuth,
  selectDashboard,
  selectDucks,
  selectMixer,
  selectSettings,
  useAppDispatch,
} from "../store/hooks";
import { DECK_COLORS } from "../theme";
import type {
  AudioGraphNodeProto,
  AudioGraphProto,
  MicCheckResponse,
} from "../types/models";

const StyledSwitch = styled(Switch)({
  "& .MuiSwitch-switchBase.Mui-checked": {
    color: DECK_COLORS.ledGreen,
    "&:hover": {
      backgroundColor: alpha(DECK_COLORS.ledGreen, 0.14),
    },
  },
  "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
    backgroundColor: DECK_COLORS.green,
    opacity: 0.75,
  },
});

const DB_TICKS = ["0 dB", "-6", "-12", "-24", "-inf"];

function sliderPercentToDbLabel(pct: number, muted: boolean): string {
  if (muted || pct <= 0) return "-inf";
  const db = 20 * Math.log10(pct / 100);
  if (db >= -0.05) return "0.0 dB";
  return `${db.toFixed(1)} dB`;
}

export interface DashboardProps {
  onOpenSetupWizard?: () => void;
}

const Dashboard = ({ onOpenSetupWizard }: DashboardProps = {}) => {
  const auth = useSelector(selectAuth, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);
  const dashboard = useSelector(selectDashboard, shallowEqual);
  const mixer = useSelector(selectMixer, shallowEqual);
  const settings = useSelector(selectSettings, shallowEqual);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const [filterQuery, setFilterQuery] = useState("");
  const [gainPercent, setGainPercent] = useState<number>(75);
  const [muted, setMuted] = useState<boolean>(false);
  const [lastGainBeforeMute, setLastGainBeforeMute] = useState<number>(75);

  // Map every graphId currently attached to ANY Studio Mixer strip -> list of strip names using it.
  const mixerGraphUsersMap = useMemo(() => {
    const map = new Map<string, string[]>();
    if (!mixer.enabled) return map;
    for (const strip of mixer.strips) {
      if (!strip.graphId) continue;
      const list = map.get(strip.graphId) ?? [];
      list.push(strip.name || strip.id);
      map.set(strip.graphId, list);
    }
    return map;
  }, [mixer.enabled, mixer.strips]);

  const activeMixerFxStrips = useMemo(
    () => (mixer.enabled ? mixer.strips.filter((s) => Boolean(s.graphId)) : []),
    [mixer.enabled, mixer.strips]
  );

  // When Studio Mixer is active, Home mirrors the primary hardware/FX strip (e.g. Mic 1)
  // for 1-click preset activation & Quick Voice Controls, while lighting up ALL strips' FX cards.
  const primaryMixerStrip = useMemo(() => {
    if (!mixer.enabled || mixer.strips.length === 0) return null;
    return (
      mixer.strips.find((s) => Boolean(s.graphId)) ??
      mixer.strips.find((s) => s.sourceKind === "MIXER_SOURCE_DEVICE") ??
      mixer.strips[0]
    );
  }, [mixer.enabled, mixer.strips]);

  const effectiveRunningGraphId = mixer.enabled
    ? primaryMixerStrip?.graphId ?? ""
    : dashboard.currentlyRunning;

  const spectrumTapOptions = useMemo(() => {
    if (!mixer.enabled) return undefined;
    const autoMic = mixer.strips.find(
      (s) => s.sourceKind === "MIXER_SOURCE_DEVICE" && Boolean(s.deviceName)
    );
    const options: Array<{ value: string; label: string }> = [
      {
        value: "",
        label: autoMic
          ? `Auto (${autoMic.name} post-FX)`
          : "Auto (Mic / B1 Out)",
      },
    ];
    for (const strip of mixer.strips) {
      const fxSuffix = strip.graphId ? ` • ${strip.graphId}` : "";
      options.push({
        value: `strip:${strip.id}`,
        label: `Channel: ${strip.name}${fxSuffix}`,
      });
    }
    for (const bus of mixer.buses) {
      options.push({
        value: `bus:${bus.id}`,
        label: `Bus ${bus.id}: ${bus.name}`,
      });
    }
    return options;
  }, [mixer.enabled, mixer.strips, mixer.buses]);

  const getGraphUsers = (graphId: string): string[] => {
    if (!graphId) return [];
    if (mixer.enabled) {
      return mixerGraphUsersMap.get(graphId) ?? [];
    }
    return dashboard.currentlyRunning === graphId ? ["Standalone"] : [];
  };

  const isGraphIdActive = (graphId: string): boolean => {
    if (!graphId) return false;
    if (mixer.enabled) {
      return mixerGraphUsersMap.has(graphId);
    }
    return dashboard.currentlyRunning === graphId;
  };

  const mixerDeviceSummary = useMemo(() => {
    if (!mixer.enabled) return "";
    const inDev = primaryMixerStrip?.deviceName;
    const outDev = mixer.buses.find((b) => Boolean(b.deviceName))?.deviceName;
    if (inDev) return inDev;
    if (outDev) return outDev;
    return "Studio Mixer";
  }, [mixer.enabled, mixer.buses, primaryMixerStrip]);

  const canControlDecks =
    ducks.isRunning || auth.isDemo || Boolean(window.ducksApi?.process);
  const isGainEnabled =
    (ducks.isRunning && (effectiveRunningGraphId !== "" || mixer.enabled)) ||
    auth.isDemo;

  const activeGraph = useMemo(
    () =>
      dashboard.graphs.find((g) => g.id === effectiveRunningGraphId) ??
      STARTER_PRESETS.find((p) => p.graph.id === effectiveRunningGraphId)?.graph ??
      dashboard.graphs[0] ??
      null,
    [dashboard.graphs, effectiveRunningGraphId]
  );

  const activeBuiltinNodes = useMemo(
    () =>
      (activeGraph?.nodes ?? []).filter((n) =>
        isBuiltinDucksPlugin(n.instance)
      ),
    [activeGraph]
  );

  const macroControls = useMemo(() => {
    if (!activeGraph || activeBuiltinNodes.length === 0) return [];
    const findNode = (pluginName: string): AudioGraphNodeProto | undefined =>
      activeBuiltinNodes.find((n) => n.instance?.name === pluginName);
    const items: Array<{
      id: string;
      label: string;
      node: AudioGraphNodeProto;
      pluginName: string;
      paramName: string;
      value: number;
    }> = [];
    const candidates: Array<{
      id: string;
      label: string;
      pluginName: string;
      paramName: string;
    }> = [
      {
        id: "noise-removal",
        label: "Noise Removal",
        pluginName: "Ducks Denoise",
        paramName: "Strength",
      },
      {
        id: "voice-clarity",
        label: "Voice Clarity",
        pluginName: "Ducks EQ",
        paramName: "High Gain",
      },
      {
        id: "vocal-level",
        label: "Vocal Level",
        pluginName: "Ducks Comp",
        paramName: "Makeup",
      },
    ];
    for (const c of candidates) {
      const node = findNode(c.pluginName);
      if (!node) continue;
      const param = node.instance?.parameters?.find(
        (p) => p.name === c.paramName
      );
      items.push({
        ...c,
        node,
        value:
          typeof param?.value === "number" && Number.isFinite(param.value)
            ? param.value
            : param?.defaultValue ?? 0.5,
      });
    }
    return items;
  }, [activeGraph, activeBuiltinNodes]);

  const isFxBypassed = useMemo(() => {
    if (activeBuiltinNodes.length === 0) return false;
    return activeBuiltinNodes.every((n) => {
      const bp = n.instance?.parameters?.find((p) => p.name === "Bypass");
      return (bp?.value ?? 0) >= 0.5;
    });
  }, [activeBuiltinNodes]);

  const handleStartEngine = () => {
    services.processRunner.setExecConfig(
      settings.ducks.exe,
      settings.ducks.configPath
    );
    services.processRunner.start();
  };

  const applyActiveNodeParam = (
    node: AudioGraphNodeProto,
    paramName: string,
    value: number
  ) => {
    if (!activeGraph) return;
    dispatch(
      updateSavedGraphNodeParameter({
        graphId: activeGraph.id,
        nodeId: node.id,
        paramName,
        value,
      })
    );
    if (ducks.isRunning && effectiveRunningGraphId === activeGraph.id) {
      void services.audio.SetPluginParameter({
        nodeId: `${activeGraph.id}.${node.id}`,
        parameter: { name: paramName, value },
      });
    }
  };

  const handleToggleBypassAll = () => {
    if (!activeGraph || activeBuiltinNodes.length === 0) return;
    const nextValue = isFxBypassed ? 0 : 1;
    for (const node of activeBuiltinNodes) {
      applyActiveNodeParam(node, "Bypass", nextValue);
    }
  };

  const handleApplyCalibration = (res: MicCheckResponse) => {
    if (!activeGraph) return;
    const applyRaw = (pluginName: string, paramName: string, rawVal: number) => {
      const node = activeBuiltinNodes.find((n) => n.instance?.name === pluginName);
      const spec = getBuiltinPluginSpec(pluginName)?.parameters.find(
        (p) => p.name === paramName
      );
      if (!node || !spec) return;
      applyActiveNodeParam(node, paramName, rawToNormalized(spec, rawVal));
    };
    applyRaw("Ducks Gate", "Threshold", res.suggestedGateThresholdDb);
    applyRaw("Ducks Comp", "Threshold", res.suggestedCompThresholdDb);
    applyRaw("Ducks Comp", "Makeup", res.suggestedCompMakeupDb);
    applyRaw("Ducks Denoise", "Strength", res.suggestedDenoiseStrength);
  };

  const filteredGraphs = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return dashboard.graphs;
    return dashboard.graphs.filter((graph) => {
      if ((graph.id ?? "").toLowerCase().includes(q)) return true;
      return (graph.nodes ?? []).some((n) =>
        (n.instance?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [dashboard.graphs, filterQuery]);

  const handleListGraphs = () => {
    if (auth.isDemo && !ducks.isRunning) {
      return;
    }
    void dispatch(fetchGraphs());
  };

  const handleNewGraph = () => {
    void dispatch(newGraph());
    navigate("/graph");
  };

  const isGraphRunning = (graph: AudioGraphProto) => isGraphIdActive(graph.id);

  const applyMixerPrimaryStripGraph = async (graph: AudioGraphProto | null) => {
    if (!primaryMixerStrip) return;
    const nextGraphId = graph ? graph.id : "";
    dispatch(
      updateMixerStrip({
        id: primaryMixerStrip.id,
        patch: { graphId: nextGraphId },
      })
    );
    if (!ducks.isRunning) return;
    if (graph) {
      await services.audio.CreateGraph({ graph });
    }
    const nextStrips = mixer.strips.map((s) =>
      s.id === primaryMixerStrip.id ? { ...s, graphId: nextGraphId } : s
    );
    await services.audio.SetMixerState({
      state: {
        enabled: mixer.enabled,
        strips: nextStrips,
        buses: mixer.buses,
      },
    });
  };

  const toggleRun = (graph: AudioGraphProto) => {
    if (!canControlDecks) {
      return;
    }
    if (mixer.enabled && primaryMixerStrip) {
      void applyMixerPrimaryStripGraph(isGraphRunning(graph) ? null : graph);
      return;
    }
    if (auth.isDemo && !ducks.isRunning) {
      dispatch(
        setCurrentlyRunningGraph(isGraphRunning(graph) ? "" : graph.id)
      );
      return;
    }
    if (isGraphRunning(graph)) {
      void dispatch(stopGraph());
      return;
    }
    if (!ducks.isRunning && !auth.isDemo && window.ducksApi?.process) {
      dispatch(setCurrentlyRunningGraph(graph.id));
      handleStartEngine();
      return;
    }
    void dispatch(createAndEnable(graph));
  };

  const editGraph = (graph: AudioGraphProto) => {
    dispatch(setEditGraph(protoToGraph(graph)));
    dispatch(setOwnedGraphName(graph.id));
    navigate("/graph");
  };

  const activatePreset = (preset: StarterPreset) => {
    if (mixer.enabled && primaryMixerStrip) {
      void applyMixerPrimaryStripGraph(preset.graph);
      return;
    }
    dispatch(upsertSavedGraph(preset.graph));
    if (ducks.isRunning) {
      void dispatch(createAndEnable(preset.graph));
    } else if (!auth.isDemo && window.ducksApi?.process) {
      dispatch(setCurrentlyRunningGraph(preset.graph.id));
      handleStartEngine();
    } else {
      dispatch(setCurrentlyRunningGraph(preset.graph.id));
    }
  };

  const customizePreset = (preset: StarterPreset) => {
    dispatch(setEditGraph(protoToGraph(preset.graph)));
    dispatch(setOwnedGraphName(preset.name));
    navigate("/graph");
  };

  const commitGain = (numeric: number) => {
    if (!isGainEnabled) return;
    if (auth.isDemo && !ducks.isRunning) return;
    if (mixer.enabled && primaryMixerStrip) {
      const nextMuted = numeric <= 0;
      const gainDb = nextMuted
        ? -60
        : Math.max(-60, Math.min(12, Math.round(20 * Math.log10(numeric / 100) * 10) / 10));
      dispatch(
        updateMixerStrip({
          id: primaryMixerStrip.id,
          patch: { gainDb, muted: nextMuted },
        })
      );
      const nextStrips = mixer.strips.map((s) =>
        s.id === primaryMixerStrip.id ? { ...s, gainDb, muted: nextMuted } : s
      );
      void services.audio.SetMixerState({
        state: {
          enabled: mixer.enabled,
          strips: nextStrips,
          buses: mixer.buses,
        },
      });
      return;
    }
    const floatVal = numeric === 0 ? 0 : numeric / 100;
    void dispatch(setMasterGain(floatVal));
  };

  const onGainChange = (_e: unknown, value: number | number[]) => {
    const numeric = Array.isArray(value) ? value[0] : value;
    setGainPercent(numeric);
    if (numeric > 0 && muted) {
      setMuted(false);
    }
  };

  const onGainChanged = (_e: unknown, value: number | number[]) => {
    const numeric = Array.isArray(value) ? value[0] : value;
    setGainPercent(numeric);
    setMuted(numeric === 0);
    commitGain(numeric);
  };

  const toggleMute = () => {
    if (!isGainEnabled) return;
    if (muted) {
      const restore = lastGainBeforeMute > 0 ? lastGainBeforeMute : 75;
      setMuted(false);
      setGainPercent(restore);
      commitGain(restore);
    } else {
      setLastGainBeforeMute(gainPercent > 0 ? gainPercent : 75);
      setMuted(true);
      setGainPercent(0);
      commitGain(0);
    }
  };

  const displayDb = sliderPercentToDbLabel(gainPercent, muted);

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 2,
        px: { xs: 2, md: 3 },
        py: { xs: 1.5, md: 2 },
        minHeight: "100%",
      }}
    >
      <SpectrumAnalyzer
        audio={services.audio}
        isRunning={ducks.isRunning}
        isDemo={auth.isDemo}
        currentAudioDevice={ducks.currentAudioDevice}
        debug={ducks.debug}
        tapOptions={spectrumTapOptions}
        tapSource={mixer.spectrumTapSource ?? ""}
        onTapSourceChange={(sourceId) =>
          dispatch(setSpectrumTapSource(sourceId))
        }
      />

      {/* Live Status Strip */}
      <Paper
        elevation={0}
        sx={{
          px: 2,
          py: 1.1,
          borderRadius: "12px",
          bgcolor: "#122a4d",
          border: `1px solid ${DECK_COLORS.border}`,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1.25,
          backgroundImage: "none",
        }}
      >
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
          <Chip
            clickable
            size="small"
            icon={<SpeakerRoundedIcon sx={{ fontSize: 15, color: "#60a5fa !important" }} />}
            label={
              mixer.enabled
                ? `Mixer: ${mixerDeviceSummary}`
                : ducks.currentAudioDevice.inputDeviceName ||
                  ducks.currentAudioDevice.name ||
                  "Select Audio Device"
            }
            onClick={() => navigate(mixer.enabled ? "/mixer" : "/settings/audio")}
            sx={{
              bgcolor: "#0d203c",
              color: "#e2e8f0",
              border: "1px solid rgba(147, 197, 253, 0.22)",
              fontWeight: 600,
              fontSize: "0.74rem",
              maxWidth: 320,
              "&:hover": { borderColor: "#60a5fa" },
            }}
          />
          {mixer.enabled ? (
            activeMixerFxStrips.length > 0 ? (
              activeMixerFxStrips.map((strip) => (
                <Chip
                  key={strip.id}
                  clickable
                  size="small"
                  icon={
                    <GraphicEqRoundedIcon
                      sx={{
                        fontSize: 15,
                        color: `${DECK_COLORS.ledGreen} !important`,
                      }}
                    />
                  }
                  label={`${strip.name}: ${strip.graphId}`}
                  onClick={() => {
                    const g =
                      dashboard.graphs.find((x) => x.id === strip.graphId) ??
                      STARTER_PRESETS.find((p) => p.graph.id === strip.graphId)
                        ?.graph;
                    if (g) {
                      editGraph(g);
                    }
                  }}
                  sx={{
                    bgcolor: "rgba(34, 197, 94, 0.12)",
                    color: "#bbf7d0",
                    border: "1px solid rgba(34, 197, 94, 0.35)",
                    fontWeight: 700,
                    fontSize: "0.74rem",
                    "&:hover": { borderColor: DECK_COLORS.ledGreen },
                  }}
                />
              ))
            ) : (
              <Chip
                size="small"
                icon={
                  <GraphicEqRoundedIcon
                    sx={{
                      fontSize: 15,
                      color: `${DECK_COLORS.ledGreen} !important`,
                    }}
                  />
                }
                label="Studio Mixer Active (No FX)"
                sx={{
                  bgcolor: "rgba(34, 197, 94, 0.12)",
                  color: "#bbf7d0",
                  border: "1px solid rgba(34, 197, 94, 0.35)",
                  fontWeight: 700,
                  fontSize: "0.74rem",
                }}
              />
            )
          ) : (
            <Chip
              size="small"
              icon={
                <GraphicEqRoundedIcon
                  sx={{
                    fontSize: 15,
                    color: effectiveRunningGraphId
                      ? `${DECK_COLORS.ledGreen} !important`
                      : "#94a3b8 !important",
                  }}
                />
              }
              label={
                effectiveRunningGraphId
                  ? `Active: ${effectiveRunningGraphId}`
                  : "No Active Chain"
              }
              sx={{
                bgcolor: effectiveRunningGraphId
                  ? "rgba(34, 197, 94, 0.12)"
                  : "#0d203c",
                color: effectiveRunningGraphId ? "#bbf7d0" : "#94a3b8",
                border: effectiveRunningGraphId
                  ? "1px solid rgba(34, 197, 94, 0.35)"
                  : "1px solid rgba(148, 163, 184, 0.18)",
                fontWeight: 700,
                fontSize: "0.74rem",
              }}
            />
          )}
        </Box>

        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
          {!ducks.isRunning && !auth.isDemo && window.ducksApi?.process && (
            <Button
              size="small"
              variant="contained"
              startIcon={<PlayArrowRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={handleStartEngine}
              sx={{
                bgcolor: DECK_COLORS.ledGreen,
                color: "#071122",
                fontWeight: 800,
                textTransform: "none",
                borderRadius: "8px",
                fontSize: "0.75rem",
                "&:hover": { bgcolor: "#16a34a" },
              }}
            >
              Start Engine
            </Button>
          )}
          {onOpenSetupWizard && (
            <Button
              size="small"
              variant="outlined"
              startIcon={<AutoAwesomeRoundedIcon sx={{ fontSize: 15 }} />}
              onClick={onOpenSetupWizard}
              data-testid="dashboard-setup-wizard-button"
              sx={{
                borderColor: "rgba(255, 212, 59, 0.38)",
                color: DECK_COLORS.yellowLight,
                fontWeight: 700,
                textTransform: "none",
                borderRadius: "8px",
                fontSize: "0.75rem",
                "&:hover": {
                  borderColor: DECK_COLORS.yellow,
                  bgcolor: "rgba(255, 212, 59, 0.1)",
                },
              }}
            >
              Setup Wizard
            </Button>
          )}
        </Box>
      </Paper>

      {/* Simple Mode Quick Voice Macros */}
      {activeGraph && macroControls.length > 0 && (
        <Paper
          elevation={0}
          data-testid="quick-voice-macros"
          sx={{
            p: 2,
            borderRadius: "14px",
            bgcolor: "#1d3f73",
            border: "1px solid rgba(255, 212, 59, 0.24)",
            display: "flex",
            flexDirection: "column",
            gap: 1.5,
            backgroundImage: "none",
          }}
        >
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1,
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <TuneRoundedIcon sx={{ fontSize: 18, color: DECK_COLORS.yellow }} />
              <Typography
                variant="subtitle2"
                sx={{ color: "#f8fafc", fontWeight: 800 }}
              >
                Quick Voice Controls
              </Typography>
              <Chip
                size="small"
                label={activeGraph.id}
                sx={{
                  height: 20,
                  fontSize: "0.66rem",
                  fontWeight: 700,
                  bgcolor: "#102544",
                  color: "#bfdbfe",
                  border: "1px solid rgba(147, 197, 253, 0.2)",
                }}
              />
            </Box>

            <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
              <Button
                size="small"
                variant={isFxBypassed ? "contained" : "outlined"}
                data-testid="macros-bypass-toggle"
                onClick={handleToggleBypassAll}
                sx={{
                  textTransform: "none",
                  fontWeight: 700,
                  fontSize: "0.72rem",
                  borderRadius: "8px",
                  ...(isFxBypassed
                    ? {
                        bgcolor: "#f59e0b",
                        color: "#071122",
                        "&:hover": { bgcolor: "#d97706" },
                      }
                    : {
                        borderColor: "rgba(147, 197, 253, 0.3)",
                        color: "#e2e8f0",
                        "&:hover": { borderColor: "#60a5fa" },
                      }),
                }}
              >
                {isFxBypassed ? "FX Bypassed (A/B)" : "Bypass FX (A/B)"}
              </Button>
              <Button
                size="small"
                endIcon={<ArrowForwardRoundedIcon sx={{ fontSize: 15 }} />}
                onClick={() => editGraph(activeGraph)}
                sx={{
                  textTransform: "none",
                  fontWeight: 700,
                  fontSize: "0.74rem",
                  color: DECK_COLORS.yellowLight,
                  "&:hover": { bgcolor: "rgba(255, 212, 59, 0.1)" },
                }}
              >
                Customize Chain
              </Button>
            </Box>
          </Box>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "1fr",
                sm: `repeat(${macroControls.length}, minmax(0, 1fr))`,
              },
              gap: 2,
            }}
          >
            {macroControls.map((macro) => (
              <Box
                key={macro.id}
                sx={{
                  px: 1.5,
                  py: 1,
                  borderRadius: "10px",
                  bgcolor: "#122a4d",
                  border: "1px solid rgba(147, 197, 253, 0.14)",
                  opacity: isFxBypassed ? 0.55 : 1,
                  transition: "opacity 150ms ease",
                }}
              >
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    mb: 0.25,
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{ color: "#e2e8f0", fontWeight: 700 }}
                  >
                    {macro.label}
                  </Typography>
                  <Typography
                    className="font-mono"
                    sx={{
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      color: DECK_COLORS.yellow,
                    }}
                  >
                    {formatBuiltinParamValue(
                      macro.pluginName,
                      macro.paramName,
                      macro.value
                    )}
                  </Typography>
                </Box>
                <Slider
                  size="small"
                  min={0}
                  max={1}
                  step={0.005}
                  value={macro.value}
                  aria-label={macro.label}
                  onChange={(_e, val) => {
                    const num = Array.isArray(val) ? val[0] : val;
                    applyActiveNodeParam(macro.node, macro.paramName, num);
                  }}
                  sx={{
                    color: DECK_COLORS.yellow,
                    py: 0.5,
                    "& .MuiSlider-rail": {
                      bgcolor: "#071122",
                      opacity: 1,
                    },
                    "& .MuiSlider-track": { border: "none" },
                    "& .MuiSlider-thumb": {
                      width: 14,
                      height: 14,
                      bgcolor: DECK_COLORS.yellow,
                      border: "2px solid #071122",
                    },
                  }}
                />
              </Box>
            ))}
          </Box>
        </Paper>
      )}

      {ducks.isRunning && (
        <MicCheckCard
          compact
          isEngineRunning={ducks.isRunning}
          activeGraphId={activeGraph?.id}
          onApplyCalibration={handleApplyCalibration}
        />
      )}

      <Box
        sx={{
          display: "flex",
          flexDirection: "row",
          gap: 2,
          alignItems: "stretch",
          flexGrow: 1,
          minHeight: 0,
        }}
      >
        <Box
          sx={{
            flexGrow: 1,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            gap: 1.5,
          }}
        >
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1.5,
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
              <Box>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <Typography variant="h5" sx={{ color: "#f8fafc" }}>
                    Audio Decks
                  </Typography>
                  {auth.isDemo && (
                    <Chip
                      size="small"
                      label="Demo Mode"
                      sx={{
                        height: "22px",
                        fontSize: "0.68rem",
                        fontWeight: 700,
                        backgroundColor: "rgba(255, 212, 59, 0.14)",
                        color: DECK_COLORS.yellowLight,
                        border: "1px solid rgba(255, 212, 59, 0.35)",
                      }}
                    />
                  )}
                </Box>
                <Typography variant="caption" color="text.secondary">
                  {dashboard.graphs.length}{" "}
                  {dashboard.graphs.length === 1 ? "chain" : "chains"} saved
                </Typography>
              </Box>
            </Box>

            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 1,
              }}
            >
              <TextField
                size="small"
                placeholder="Filter chains..."
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRoundedIcon sx={{ fontSize: 18, color: "#64748b" }} />
                    </InputAdornment>
                  ),
                }}
                sx={{ width: { xs: "100%", sm: "200px" } }}
              />
              <Tooltip title="Refresh chains from audio engine">
                <IconButton
                  data-testid="list-graphs"
                  aria-label="List Graphs"
                  size="small"
                  onClick={handleListGraphs}
                  sx={{
                    width: 38,
                    height: 38,
                    borderRadius: "8px",
                    border: "1px solid rgba(147, 197, 253, 0.22)",
                    color: "#cbd5e1",
                    "&:hover": {
                      color: "#f8fafc",
                      borderColor: "rgba(96, 165, 250, 0.5)",
                      bgcolor: "rgba(41, 121, 255, 0.14)",
                    },
                  }}
                >
                  <RefreshRoundedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Button
                variant="contained"
                size="small"
                startIcon={<AddRoundedIcon />}
                onClick={handleNewGraph}
                sx={{ height: "38px" }}
              >
                New Graph
              </Button>
            </Box>
          </Box>

          {/* Promote Studio Starter Presets above empty hint when no custom chains exist */}
          {dashboard.graphs.length === 0 && (
            <Box sx={{ mt: 0.5 }}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.25 }}>
                <AutoAwesomeRoundedIcon sx={{ fontSize: 18, color: DECK_COLORS.yellow }} />
                <Typography variant="subtitle1" sx={{ color: "#f8fafc", fontWeight: 700 }}>
                  Studio Starter Presets
                </Typography>
                <Typography variant="caption" sx={{ color: "#94a3b8" }}>
                  Pick one to launch your first voice chain in 1 click
                </Typography>
              </Box>
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: {
                    xs: "1fr",
                    md: "repeat(2, minmax(0, 1fr))",
                    xl: "repeat(4, minmax(0, 1fr))",
                  },
                  gap: 1.5,
                }}
              >
                {STARTER_PRESETS.map((preset) => {
                  const isActive = isGraphIdActive(preset.graph.id);
                  const users = getGraphUsers(preset.graph.id);
                  return (
                    <Paper
                      key={preset.id}
                      sx={{
                        p: 1.5,
                        borderRadius: "12px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 0.9,
                        backgroundColor: isActive ? "#244c88" : "#122a4d",
                        border: `1px solid ${
                          isActive ? preset.accentColor : "rgba(147, 197, 253, 0.16)"
                        }`,
                        transition: "border-color 180ms ease, background-color 180ms ease",
                        "&:hover": { borderColor: preset.accentColor },
                      }}
                    >
                      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 0.75 }}>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0 }}>
                          <Box
                            sx={{
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              bgcolor: preset.accentColor,
                              boxShadow: isActive ? `0 0 8px ${preset.accentColor}` : "none",
                              flexShrink: 0,
                            }}
                          />
                          <Typography variant="subtitle2" sx={{ color: "#f8fafc", fontWeight: 700 }} noWrap>
                            {preset.name}
                          </Typography>
                        </Box>
                        {isActive && users.length > 0 && (
                          <Chip
                            size="small"
                            label={users.join(", ")}
                            sx={{
                              height: 19,
                              fontSize: "0.62rem",
                              fontWeight: 800,
                              bgcolor: "rgba(34, 197, 94, 0.16)",
                              color: "#4ade80",
                              border: "1px solid rgba(34, 197, 94, 0.38)",
                            }}
                          />
                        )}
                      </Box>
                      <Typography variant="caption" sx={{ color: "#cbd5e1", lineHeight: 1.35 }}>
                        {preset.tagline}
                      </Typography>
                      <Typography variant="caption" sx={{ color: "#94a3b8", fontSize: "0.66rem" }}>
                        Best for: {preset.recommendedFor}
                      </Typography>
                      <Box sx={{ mt: "auto", pt: 0.75, display: "flex", gap: 0.75 }}>
                        <Button
                          size="small"
                          variant="contained"
                          onClick={() => activatePreset(preset)}
                          sx={{
                            flexGrow: 1,
                            textTransform: "none",
                            fontWeight: 700,
                            fontSize: "0.72rem",
                            borderRadius: "7px",
                            bgcolor: isActive ? DECK_COLORS.ledGreen : preset.accentColor,
                            color: "#071122",
                            "&:hover": {
                              bgcolor: isActive ? "#16a34a" : preset.accentColor,
                              opacity: 0.92,
                            },
                          }}
                        >
                          {isActive ? "Active" : "Activate"}
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          onClick={() => customizePreset(preset)}
                          sx={{
                            textTransform: "none",
                            fontWeight: 600,
                            fontSize: "0.72rem",
                            borderRadius: "7px",
                            borderColor: "rgba(147, 197, 253, 0.25)",
                            color: "#dbeafe",
                            "&:hover": { borderColor: "#60a5fa" },
                          }}
                        >
                          Customize
                        </Button>
                      </Box>
                    </Paper>
                  );
                })}
              </Box>
            </Box>
          )}

          {filteredGraphs.length === 0 ? (
            <Paper
              sx={{
                p: dashboard.graphs.length === 0 ? 2.25 : 4,
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1.5,
                borderRadius: "12px",
                border: `1px dashed ${DECK_COLORS.borderStrong}`,
                backgroundColor: "rgba(24, 35, 58, 0.4)",
              }}
            >
              <Typography variant="body2" color="text.secondary">
                {dashboard.graphs.length === 0
                  ? "Prefer building from scratch? Create a blank patchbay graph."
                  : "No matching chains — try clearing your search filter."}
              </Typography>
              {dashboard.graphs.length === 0 && (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<AddRoundedIcon />}
                  onClick={handleNewGraph}
                  sx={{ textTransform: "none", fontWeight: 700 }}
                >
                  Create Blank Graph
                </Button>
              )}
            </Paper>
          ) : (
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  lg: "repeat(2, minmax(0, 1fr))",
                },
                gap: 2,
              }}
            >
              {filteredGraphs.map((graph, i) => {
                const running = isGraphRunning(graph);
                const users = getGraphUsers(graph.id);
                const pluginNames = (graph.nodes ?? [])
                  .filter((n) => n.instance?.name)
                  .map((n) => n.instance!.name);
                const visiblePlugins = pluginNames.slice(0, 3);
                const extraCount = pluginNames.length - visiblePlugins.length;

                return (
                  <Paper
                    key={graph.id || i}
                    sx={{
                      p: 1.75,
                      borderRadius: "14px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 1.1,
                      backgroundColor: running ? "#244c88" : DECK_COLORS.panel,
                      border: running
                        ? "1px solid rgba(34, 197, 94, 0.5)"
                        : `1px solid ${DECK_COLORS.border}`,
                      boxShadow: running
                        ? "0 0 0 1px rgba(34, 197, 94, 0.18), 0 8px 24px rgba(0, 0, 0, 0.3)"
                        : "none",
                      transition:
                        "border-color 0.2s ease, background-color 0.2s ease, box-shadow 0.2s ease",
                      "&:hover": {
                        borderColor: running
                          ? "rgba(34, 197, 94, 0.72)"
                          : "rgba(96, 165, 250, 0.38)",
                      },
                    }}
                  >
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "flex-start",
                        justifyContent: "space-between",
                        gap: 1,
                      }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 0.6, mb: 0.75 }}>
                          <Chip
                            size="small"
                            label={running ? "LIVE" : "READY"}
                            icon={
                              <Box
                                sx={{
                                  width: "6px",
                                  height: "6px",
                                  borderRadius: "50%",
                                  ml: "8px !important",
                                  backgroundColor: running
                                    ? DECK_COLORS.ledGreen
                                    : "#64748b",
                                  boxShadow: running
                                    ? "0 0 8px rgba(0, 230, 57, 0.9)"
                                    : "none",
                                }}
                              />
                            }
                            sx={{
                              height: "20px",
                              fontSize: "0.62rem",
                              fontWeight: 800,
                              letterSpacing: "0.08em",
                              backgroundColor: running
                                ? "rgba(34, 197, 94, 0.14)"
                                : "rgba(100, 116, 139, 0.14)",
                              color: running ? DECK_COLORS.ledGreen : "#94a3b8",
                              border: running
                                ? "1px solid rgba(34, 197, 94, 0.35)"
                                : "1px solid rgba(148, 163, 184, 0.18)",
                            }}
                          />
                          {running &&
                            users.map((channelLabel) => (
                              <Chip
                                key={channelLabel}
                                size="small"
                                label={`On: ${channelLabel}`}
                                sx={{
                                  height: "20px",
                                  fontSize: "0.62rem",
                                  fontWeight: 700,
                                  backgroundColor: "rgba(41, 121, 255, 0.18)",
                                  color: "#93c5fd",
                                  border: "1px solid rgba(96, 165, 250, 0.35)",
                                }}
                              />
                            ))}
                        </Box>
                        <Typography
                          variant="h6"
                          noWrap
                          sx={{ color: "#f8fafc", fontWeight: 700 }}
                        >
                          {graph.id}
                        </Typography>
                      </Box>

                      <Tooltip title={running ? "Stop Chain" : "Activate Chain"}>
                        <span>
                          <StyledSwitch
                            disabled={!canControlDecks}
                            data-testid={`toggle-run-${i}`}
                            checked={running}
                            onChange={() => toggleRun(graph)}
                            size="small"
                            color="default"
                          />
                        </span>
                      </Tooltip>
                    </Box>

                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                      <Tooltip title="Nodes">
                        <Chip
                          size="small"
                          icon={
                            <WorkspacesRoundedIcon
                              sx={{ fontSize: "14px !important" }}
                            />
                          }
                          label={`${graph.nodes?.length ?? 0} nodes`}
                          variant="outlined"
                          sx={{ fontSize: "0.7rem", height: "24px" }}
                        />
                      </Tooltip>
                      <Tooltip title="Connections">
                        <Chip
                          size="small"
                          icon={
                            <DeviceHubRoundedIcon
                              sx={{ fontSize: "14px !important" }}
                            />
                          }
                          label={`${graph.connections?.length ?? 0} links`}
                          variant="outlined"
                          sx={{ fontSize: "0.7rem", height: "24px" }}
                        />
                      </Tooltip>
                    </Box>

                    {visiblePlugins.length > 0 && (
                      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.6 }}>
                        {visiblePlugins.map((name, idx) => (
                          <Chip
                            key={`${name}-${idx}`}
                            size="small"
                            label={name}
                            sx={{
                              height: "21px",
                              fontSize: "0.66rem",
                              backgroundColor: "rgba(41, 121, 255, 0.12)",
                              color: "#93c5fd",
                              border: "1px solid rgba(96, 165, 250, 0.2)",
                            }}
                          />
                        ))}
                        {extraCount > 0 && (
                          <Chip
                            size="small"
                            label={`+${extraCount}`}
                            sx={{
                              height: "21px",
                              fontSize: "0.66rem",
                              backgroundColor: "rgba(148, 163, 184, 0.12)",
                              color: "#94a3b8",
                            }}
                          />
                        )}
                      </Box>
                    )}

                    <Box
                      sx={{
                        mt: "auto",
                        pt: 0.75,
                        borderTop: `1px solid ${DECK_COLORS.border}`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 1,
                      }}
                    >
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<OpenInNewRoundedIcon sx={{ fontSize: 16 }} />}
                        data-testid={`edit-graph-${i}`}
                        onClick={() => editGraph(graph)}
                        sx={{
                          borderColor: "rgba(96, 165, 250, 0.3)",
                          color: "#bfdbfe",
                          "&:hover": {
                            borderColor: DECK_COLORS.blueLight,
                            backgroundColor: "rgba(41, 121, 255, 0.14)",
                          },
                        }}
                      >
                        Load in Editor
                      </Button>

                      <Tooltip title="Delete Chain">
                        <IconButton
                          size="small"
                          aria-label={`Delete ${graph.id}`}
                          onClick={() => dispatch(deleteSavedGraph(graph.id))}
                          sx={{
                            color: "#64748b",
                            "&:hover": {
                              color: DECK_COLORS.red,
                              backgroundColor: "rgba(244, 63, 94, 0.12)",
                            },
                          }}
                        >
                          <DeleteOutlineRoundedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  </Paper>
                );
              })}
            </Box>
          )}

          {/* Starter Voice Presets (below saved chains when user already has chains) */}
          {dashboard.graphs.length > 0 && (
          <Box sx={{ mt: 1 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.25 }}>
              <AutoAwesomeRoundedIcon sx={{ fontSize: 18, color: DECK_COLORS.yellow }} />
              <Typography variant="subtitle1" sx={{ color: "#f8fafc", fontWeight: 700 }}>
                Studio Starter Presets
              </Typography>
              <Typography variant="caption" sx={{ color: "#94a3b8" }}>
                1-click voice chains built with native Ducks DSP
              </Typography>
            </Box>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  md: "repeat(2, minmax(0, 1fr))",
                  xl: "repeat(4, minmax(0, 1fr))",
                },
                gap: 1.5,
              }}
            >
              {STARTER_PRESETS.map((preset) => {
                const isActive = isGraphIdActive(preset.graph.id);
                const users = getGraphUsers(preset.graph.id);
                return (
                  <Paper
                    key={preset.id}
                    sx={{
                      p: 1.5,
                      borderRadius: "12px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 0.9,
                      backgroundColor: isActive ? "#244c88" : "#122a4d",
                      border: `1px solid ${
                        isActive ? preset.accentColor : "rgba(147, 197, 253, 0.16)"
                      }`,
                      transition: "border-color 180ms ease, background-color 180ms ease",
                      "&:hover": {
                        borderColor: preset.accentColor,
                      },
                    }}
                  >
                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 0.75 }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0 }}>
                        <Box
                          sx={{
                            width: 8,
                            height: 8,
                            borderRadius: "50%",
                            bgcolor: preset.accentColor,
                            boxShadow: isActive ? `0 0 8px ${preset.accentColor}` : "none",
                            flexShrink: 0,
                          }}
                        />
                        <Typography variant="subtitle2" sx={{ color: "#f8fafc", fontWeight: 700 }} noWrap>
                          {preset.name}
                        </Typography>
                      </Box>
                      {isActive && users.length > 0 && (
                        <Chip
                          size="small"
                          label={users.join(", ")}
                          sx={{
                            height: 19,
                            fontSize: "0.62rem",
                            fontWeight: 800,
                            bgcolor: "rgba(34, 197, 94, 0.16)",
                            color: "#4ade80",
                            border: "1px solid rgba(34, 197, 94, 0.38)",
                          }}
                        />
                      )}
                    </Box>
                    <Typography variant="caption" sx={{ color: "#cbd5e1", lineHeight: 1.35 }}>
                      {preset.tagline}
                    </Typography>
                    <Typography variant="caption" sx={{ color: "#94a3b8", fontSize: "0.66rem" }}>
                      Best for: {preset.recommendedFor}
                    </Typography>
                    <Box sx={{ mt: "auto", pt: 0.75, display: "flex", gap: 0.75 }}>
                      <Button
                        size="small"
                        variant="contained"
                        onClick={() => activatePreset(preset)}
                        sx={{
                          flexGrow: 1,
                          textTransform: "none",
                          fontWeight: 700,
                          fontSize: "0.72rem",
                          borderRadius: "7px",
                          bgcolor: isActive ? DECK_COLORS.ledGreen : preset.accentColor,
                          color: "#071122",
                          "&:hover": {
                            bgcolor: isActive ? "#16a34a" : preset.accentColor,
                            opacity: 0.92,
                          },
                        }}
                      >
                        {isActive ? "Active" : "Activate"}
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => customizePreset(preset)}
                        sx={{
                          textTransform: "none",
                          fontWeight: 600,
                          fontSize: "0.72rem",
                          borderRadius: "7px",
                          borderColor: "rgba(147, 197, 253, 0.25)",
                          color: "#dbeafe",
                          "&:hover": {
                            borderColor: "#60a5fa",
                          },
                        }}
                      >
                        Customize
                      </Button>
                    </Box>
                  </Paper>
                );
              })}
            </Box>
          </Box>
          )}
        </Box>

        {/* Master Gain Vertical Fader Strip */}
        <Paper
          sx={{
            width: "100px",
            flexShrink: 0,
            borderRadius: "14px",
            backgroundColor: "#122a4d",
            border: `1px solid ${DECK_COLORS.border}`,
            p: 1.5,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "space-between",
            minHeight: "260px",
          }}
        >
          <Typography
            className="font-mono"
            sx={{
              fontSize: "0.66rem",
              fontWeight: 800,
              letterSpacing: "0.14em",
              color: "#b6cbe6",
            }}
          >
            MASTER
          </Typography>

          <Box
            sx={{
              width: "100%",
              py: 0.4,
              borderRadius: "6px",
              textAlign: "center",
              backgroundColor: DECK_COLORS.oled,
              border: "1px solid rgba(147, 197, 253, 0.18)",
            }}
          >
            <Typography
              className="font-mono"
              sx={{
                fontSize: "0.68rem",
                fontWeight: 700,
                color: muted
                  ? DECK_COLORS.red
                  : isGainEnabled
                  ? DECK_COLORS.yellowLight
                  : "#64748b",
              }}
            >
              {displayDb}
            </Typography>
          </Box>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "1fr auto 1fr",
              alignItems: "stretch",
              justifyItems: "center",
              columnGap: "12px",
              flexGrow: 1,
              py: 1.5,
              width: "100%",
            }}
          >
            <Box
              sx={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                justifySelf: "end",
                height: "100%",
                minHeight: "120px",
                textAlign: "right",
              }}
            >
              {DB_TICKS.map((tick) => (
                <Typography
                  key={tick}
                  className="font-mono"
                  sx={{
                    fontSize: "0.58rem",
                    color: "#94b3d6",
                    lineHeight: 1,
                  }}
                >
                  {tick}
                </Typography>
              ))}
            </Box>

            <Slider
              data-testid="volume-slider"
              aria-label="Gain"
              orientation="vertical"
              value={muted ? 0 : gainPercent}
              onChange={onGainChange}
              onChangeCommitted={onGainChanged}
              disabled={!isGainEnabled}
              sx={{
                padding: "0 !important",
                height: "100%",
                minHeight: "120px",
                "& .MuiSlider-rail": {
                  width: 6,
                  opacity: 1,
                  backgroundColor: DECK_COLORS.oled,
                  border: "1px solid rgba(147, 197, 253, 0.22)",
                },
                "& .MuiSlider-track": {
                  width: 6,
                  border: "none",
                  background: `linear-gradient(0deg, ${DECK_COLORS.blue} 0%, ${DECK_COLORS.blueLight} 100%)`,
                },
                "& .MuiSlider-thumb": {
                  width: 24,
                  height: 10,
                  borderRadius: "3px",
                  backgroundColor: muted ? DECK_COLORS.red : DECK_COLORS.yellow,
                  border: "1px solid rgba(16, 37, 68, 0.9)",
                  boxShadow: "0 2px 8px rgba(4, 14, 30, 0.55)",
                  "&:hover, &.Mui-focusVisible": {
                    boxShadow: "0 0 0 5px rgba(255, 212, 59, 0.25)",
                  },
                },
              }}
            />

            <Box />
          </Box>

          <Tooltip title={muted ? "Unmute Master" : "Mute Master"}>
            <span>
              <IconButton
                size="small"
                disabled={!isGainEnabled}
                onClick={toggleMute}
                aria-label={muted ? "Unmute" : "Mute"}
                sx={{
                  width: "100%",
                  borderRadius: "8px",
                  border: `1px solid ${
                    muted ? "rgba(244, 63, 94, 0.55)" : DECK_COLORS.borderStrong
                  }`,
                  backgroundColor: muted
                    ? "rgba(244, 63, 94, 0.18)"
                    : "rgba(148, 163, 184, 0.08)",
                  color: muted ? DECK_COLORS.red : "#cbd5e1",
                  "&:hover": {
                    backgroundColor: muted
                      ? "rgba(244, 63, 94, 0.28)"
                      : "rgba(148, 163, 184, 0.16)",
                  },
                }}
              >
                {muted ? (
                  <VolumeOffRoundedIcon fontSize="small" />
                ) : (
                  <VolumeUpRoundedIcon fontSize="small" />
                )}
              </IconButton>
            </span>
          </Tooltip>
        </Paper>
      </Box>
    </Box>
  );
};

export default Dashboard;
