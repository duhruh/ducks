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
  ListSubheader,
  MenuItem,
  Paper,
  Select,
  Slider,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha, styled } from "@mui/material/styles";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { protoToGraph } from "../components/graph/types";
import MicCheckCard from "../components/MicCheckCard";
import SpectrumAnalyzer from "../components/SpectrumAnalyzer";
import { deepCopy } from "../core/utils";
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
} from "../reducers/dashboard";
import { setMasterGain } from "../reducers/ducks";
import { newGraph, setEditGraph, setOwnedGraphName } from "../reducers/graph";
import {
  setSpectrumTapSource,
  updateMixerBus,
  updateMixerStrip,
} from "../reducers/mixer";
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
  MixerBusConfig,
  MixerStripConfig,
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
const MIXER_DB_TICKS = ["+12", "0 dB", "-12", "-30", "-inf"];

const BUILTIN_PRESET_IDS = new Set(
  STARTER_PRESETS.map((p) => p.graph.id.trim().toLowerCase())
);

type DeckFilter = "all" | "custom" | "builtin";

type UnifiedDeckItem =
  | {
      kind: "custom";
      key: string;
      title: string;
      graph: AudioGraphProto;
    }
  | {
      kind: "builtin";
      key: string;
      title: string;
      graph: AudioGraphProto;
      preset: StarterPreset;
    };

interface MixerFaderTarget {
  kind: "bus" | "strip";
  key: string;
  id: string;
  shortLabel: string;
  fullLabel: string;
  gainDb: number;
  muted: boolean;
}

function sliderPercentToDbLabel(pct: number, muted: boolean): string {
  if (muted || pct <= 0) return "-inf";
  const db = 20 * Math.log10(pct / 100);
  if (db >= -0.05) return "0.0 dB";
  return `${db.toFixed(1)} dB`;
}

function formatMixerDbLabel(gainDb: number, muted: boolean): string {
  if (muted || gainDb <= -60) return "-inf";
  if (Math.abs(gainDb) < 0.05) return "0.0 dB";
  if (gainDb > 0) return `+${gainDb.toFixed(1)} dB`;
  return `${gainDb.toFixed(1)} dB`;
}

function formatBusShortLabel(id: string, name: string): string {
  const upperId = id.toUpperCase();
  const lower = name.toLowerCase();
  if (lower.includes("monitor")) return `${upperId} MON`;
  if (lower.includes("headphone")) return `${upperId} MON`;
  if (lower.includes("speaker")) return `${upperId} SPK`;
  if (lower.includes("mic") || lower.includes("chat")) return `${upperId} MIC`;
  if (lower.includes("stream")) return `${upperId} STR`;
  const firstWord = name.trim().split(/\s+/)[0]?.slice(0, 4).toUpperCase();
  return firstWord ? `${upperId} ${firstWord}` : upperId;
}

function formatStripShortLabel(name: string): string {
  const clean = name.trim();
  if (!clean) return "STRIP";
  return clean.length <= 8
    ? clean.toUpperCase()
    : `${clean.slice(0, 7).toUpperCase()}…`;
}

function getMacroOverrideKey(
  graphId: string,
  nodeId: string,
  paramName: string
): string {
  return `${graphId}::${nodeId}::${paramName}`;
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
  const [deckFilter, setDeckFilter] = useState<DeckFilter>("all");
  const [selectedMacroStripId, setSelectedMacroStripId] = useState<string>("");
  const [presetMacroOverrides, setPresetMacroOverrides] = useState<
    Record<string, number>
  >({});
  const [faderTargetKey, setFaderTargetKey] = useState<string>("bus:A1");
  const [gainPercent, setGainPercent] = useState<number>(75);
  const [muted, setMuted] = useState<boolean>(false);
  const [lastGainBeforeMute, setLastGainBeforeMute] = useState<number>(75);

  const mixerPushTimerRef = useRef<number | null>(null);
  const pendingMixerPushRef = useRef<{
    enabled: boolean;
    strips: MixerStripConfig[];
    buses: MixerBusConfig[];
  } | null>(null);

  useEffect(() => {
    return () => {
      if (mixerPushTimerRef.current !== null) {
        window.clearTimeout(mixerPushTimerRef.current);
      }
    };
  }, []);

  const pushMixerState = useCallback(
    (
      nextStrips: MixerStripConfig[],
      nextBuses: MixerBusConfig[],
      immediate = false
    ) => {
      if (!ducks.isRunning) return;
      const nextState = {
        enabled: mixer.enabled,
        strips: nextStrips,
        buses: nextBuses,
      };
      if (immediate) {
        if (mixerPushTimerRef.current !== null) {
          window.clearTimeout(mixerPushTimerRef.current);
          mixerPushTimerRef.current = null;
        }
        pendingMixerPushRef.current = null;
        void services.audio.SetMixerState({ state: nextState });
        return;
      }
      pendingMixerPushRef.current = nextState;
      if (mixerPushTimerRef.current === null) {
        mixerPushTimerRef.current = window.setTimeout(() => {
          mixerPushTimerRef.current = null;
          const payload = pendingMixerPushRef.current;
          pendingMixerPushRef.current = null;
          if (payload) {
            void services.audio.SetMixerState({ state: payload });
          }
        }, 35);
      }
    },
    [ducks.isRunning, mixer.enabled]
  );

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
  // for 1-click preset activation & default Quick Voice Controls, while lighting up ALL strips' FX cards.
  const primaryMixerStrip = useMemo(() => {
    if (!mixer.enabled || mixer.strips.length === 0) return null;
    return (
      mixer.strips.find((s) => Boolean(s.graphId)) ??
      mixer.strips.find((s) => s.sourceKind === "MIXER_SOURCE_DEVICE") ??
      mixer.strips[0]
    );
  }, [mixer.enabled, mixer.strips]);

  const effectiveMacroStrip = useMemo(() => {
    if (!mixer.enabled) return null;
    if (selectedMacroStripId) {
      const match = activeMixerFxStrips.find(
        (s) => s.id === selectedMacroStripId
      );
      if (match) return match;
    }
    return primaryMixerStrip;
  }, [
    mixer.enabled,
    selectedMacroStripId,
    activeMixerFxStrips,
    primaryMixerStrip,
  ]);

  const effectiveRunningGraphId = mixer.enabled
    ? primaryMixerStrip?.graphId ?? ""
    : dashboard.currentlyRunning;

  const macroGraphId = mixer.enabled
    ? effectiveMacroStrip?.graphId ?? ""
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

  const activeGraph = useMemo(() => {
    if (macroGraphId) {
      const starter = STARTER_PRESETS.find(
        (p) =>
          p.graph.id.trim().toLowerCase() === macroGraphId.trim().toLowerCase()
      );
      if (starter) return starter.graph;
      const saved = dashboard.graphs.find((g) => g.id === macroGraphId);
      if (saved) return saved;
    }
    return dashboard.graphs[0] ?? null;
  }, [dashboard.graphs, macroGraphId]);

  const activeBuiltinNodes = useMemo(
    () =>
      (activeGraph?.nodes ?? []).filter((n) =>
        isBuiltinDucksPlugin(n.instance)
      ),
    [activeGraph]
  );

  const isActiveGraphBuiltIn = Boolean(
    activeGraph &&
      BUILTIN_PRESET_IDS.has((activeGraph.id ?? "").trim().toLowerCase())
  );

  const getEffectiveNodeParamValue = useCallback(
    (
      graphId: string,
      node: AudioGraphNodeProto,
      paramName: string,
      fallback: number
    ): number => {
      if (BUILTIN_PRESET_IDS.has(graphId.trim().toLowerCase())) {
        const override =
          presetMacroOverrides[getMacroOverrideKey(graphId, node.id, paramName)];
        if (typeof override === "number" && Number.isFinite(override)) {
          return override;
        }
      }
      const param = node.instance?.parameters?.find(
        (p) => p.name === paramName
      );
      return typeof param?.value === "number" && Number.isFinite(param.value)
        ? param.value
        : param?.defaultValue ?? fallback;
    },
    [presetMacroOverrides]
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
      items.push({
        ...c,
        node,
        value: getEffectiveNodeParamValue(
          activeGraph.id,
          node,
          c.paramName,
          0.5
        ),
      });
    }
    return items;
  }, [activeGraph, activeBuiltinNodes, getEffectiveNodeParamValue]);

  const isFxBypassed = useMemo(() => {
    if (!activeGraph || activeBuiltinNodes.length === 0) return false;
    return activeBuiltinNodes.every(
      (n) => getEffectiveNodeParamValue(activeGraph.id, n, "Bypass", 0) >= 0.5
    );
  }, [activeGraph, activeBuiltinNodes, getEffectiveNodeParamValue]);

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
    if (isActiveGraphBuiltIn) {
      const key = getMacroOverrideKey(activeGraph.id, node.id, paramName);
      setPresetMacroOverrides((prev) => ({ ...prev, [key]: value }));
    } else {
      dispatch(
        updateSavedGraphNodeParameter({
          graphId: activeGraph.id,
          nodeId: node.id,
          paramName,
          value,
        })
      );
    }
    if (ducks.isRunning && isGraphIdActive(activeGraph.id)) {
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

  // Exclude any legacy duplicate in dashboard.graphs whose id matches a built-in starter preset.
  const customGraphs = useMemo(
    () =>
      dashboard.graphs.filter(
        (g) => !BUILTIN_PRESET_IDS.has((g.id ?? "").trim().toLowerCase())
      ),
    [dashboard.graphs]
  );

  const unifiedDecks = useMemo<UnifiedDeckItem[]>(() => {
    const customItems: UnifiedDeckItem[] = customGraphs.map((graph, idx) => ({
      kind: "custom",
      key: `custom:${graph.id || idx}`,
      title: graph.id,
      graph,
    }));
    const builtinItems: UnifiedDeckItem[] = STARTER_PRESETS.map((preset) => ({
      kind: "builtin",
      key: `builtin:${preset.id}`,
      title: preset.name,
      graph: preset.graph,
      preset,
    }));
    return [...customItems, ...builtinItems];
  }, [customGraphs]);

  const filteredDecks = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return unifiedDecks.filter((item) => {
      if (deckFilter === "custom" && item.kind !== "custom") return false;
      if (deckFilter === "builtin" && item.kind !== "builtin") return false;
      if (!q) return true;
      if (item.title.toLowerCase().includes(q)) return true;
      if ((item.graph.id ?? "").toLowerCase().includes(q)) return true;
      if (
        item.kind === "builtin" &&
        (item.preset.tagline.toLowerCase().includes(q) ||
          item.preset.recommendedFor.toLowerCase().includes(q))
      ) {
        return true;
      }
      return (item.graph.nodes ?? []).some((n) =>
        (n.instance?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [unifiedDecks, deckFilter, filterQuery]);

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

  const applyMixerStripGraph = async (
    targetStrip: MixerStripConfig,
    graph: AudioGraphProto | null
  ) => {
    const nextGraphId = graph ? graph.id : "";
    dispatch(
      updateMixerStrip({
        id: targetStrip.id,
        patch: { graphId: nextGraphId },
      })
    );
    if (!ducks.isRunning) return;
    if (graph) {
      await services.audio.CreateGraph({ graph });
    }
    const nextStrips = mixer.strips.map((s) =>
      s.id === targetStrip.id ? { ...s, graphId: nextGraphId } : s
    );
    await services.audio.SetMixerState({
      state: {
        enabled: mixer.enabled,
        strips: nextStrips,
        buses: mixer.buses,
      },
    });
  };

  const stopGraphOnMixerStrips = async (graphId: string) => {
    const matchingStrips = mixer.strips.filter((s) => s.graphId === graphId);
    if (matchingStrips.length === 0) return;
    const clearedIds = new Set(matchingStrips.map((s) => s.id));
    for (const strip of matchingStrips) {
      dispatch(updateMixerStrip({ id: strip.id, patch: { graphId: "" } }));
    }
    if (!ducks.isRunning) return;
    const nextStrips = mixer.strips.map((s) =>
      clearedIds.has(s.id) ? { ...s, graphId: "" } : s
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
    const running = isGraphRunning(graph);
    if (mixer.enabled) {
      if (running) {
        void stopGraphOnMixerStrips(graph.id);
      } else if (primaryMixerStrip) {
        void applyMixerStripGraph(primaryMixerStrip, graph);
      }
      return;
    }
    if (auth.isDemo && !ducks.isRunning) {
      dispatch(setCurrentlyRunningGraph(running ? "" : graph.id));
      return;
    }
    if (running) {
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
    dispatch(setEditGraph(protoToGraph(deepCopy(graph))));
    dispatch(setOwnedGraphName(graph.id));
    navigate("/graph");
  };

  const customizePreset = (preset: StarterPreset) => {
    dispatch(setEditGraph(protoToGraph(deepCopy(preset.graph))));
    dispatch(setOwnedGraphName(preset.name));
    navigate("/graph");
  };

  const mixerFaderOptions = useMemo<MixerFaderTarget[]>(() => {
    if (!mixer.enabled) return [];
    const busTargets: MixerFaderTarget[] = mixer.buses.map((bus) => ({
      kind: "bus",
      key: `bus:${bus.id}`,
      id: bus.id,
      shortLabel: formatBusShortLabel(bus.id, bus.name),
      fullLabel: `${bus.id} · ${bus.name}`,
      gainDb: bus.gainDb,
      muted: bus.muted,
    }));
    const stripTargets: MixerFaderTarget[] = mixer.strips.map((strip) => ({
      kind: "strip",
      key: `strip:${strip.id}`,
      id: strip.id,
      shortLabel: formatStripShortLabel(strip.name || strip.id),
      fullLabel: strip.name || strip.id,
      gainDb: strip.gainDb,
      muted: strip.muted,
    }));
    return [...busTargets, ...stripTargets];
  }, [mixer.enabled, mixer.buses, mixer.strips]);

  const selectedMixerFaderTarget = useMemo<MixerFaderTarget | null>(() => {
    if (!mixer.enabled || mixerFaderOptions.length === 0) return null;
    return (
      mixerFaderOptions.find((opt) => opt.key === faderTargetKey) ??
      mixerFaderOptions.find((opt) => opt.key === "bus:A1") ??
      mixerFaderOptions.find((opt) => opt.kind === "bus") ??
      (primaryMixerStrip
        ? mixerFaderOptions.find(
            (opt) => opt.key === `strip:${primaryMixerStrip.id}`
          )
        : undefined) ??
      mixerFaderOptions[0]
    );
  }, [mixer.enabled, mixerFaderOptions, faderTargetKey, primaryMixerStrip]);

  const applyMixerTargetPatch = (
    target: MixerFaderTarget,
    patch: { gainDb?: number; muted?: boolean },
    immediate: boolean
  ) => {
    if (target.kind === "bus") {
      dispatch(updateMixerBus({ id: target.id, patch }));
      const nextBuses = mixer.buses.map((b) =>
        b.id === target.id ? { ...b, ...patch } : b
      );
      pushMixerState(mixer.strips, nextBuses, immediate);
    } else {
      dispatch(updateMixerStrip({ id: target.id, patch }));
      const nextStrips = mixer.strips.map((s) =>
        s.id === target.id ? { ...s, ...patch } : s
      );
      pushMixerState(nextStrips, mixer.buses, immediate);
    }
  };

  const commitStandaloneGain = (numeric: number) => {
    if (!isGainEnabled) return;
    if (auth.isDemo && !ducks.isRunning) return;
    const floatVal = numeric === 0 ? 0 : numeric / 100;
    void dispatch(setMasterGain(floatVal));
  };

  const onGainChange = (_e: unknown, value: number | number[]) => {
    const numeric = Array.isArray(value) ? value[0] : value;
    if (mixer.enabled && selectedMixerFaderTarget) {
      const clampedDb = Math.max(-60, Math.min(12, Math.round(numeric * 2) / 2));
      const patch =
        selectedMixerFaderTarget.muted && clampedDb > -60
          ? { gainDb: clampedDb, muted: false }
          : { gainDb: clampedDb };
      applyMixerTargetPatch(selectedMixerFaderTarget, patch, false);
      return;
    }
    setGainPercent(numeric);
    if (numeric > 0 && muted) {
      setMuted(false);
    }
  };

  const onGainChanged = (_e: unknown, value: number | number[]) => {
    const numeric = Array.isArray(value) ? value[0] : value;
    if (mixer.enabled && selectedMixerFaderTarget) {
      const clampedDb = Math.max(-60, Math.min(12, Math.round(numeric * 2) / 2));
      const patch =
        selectedMixerFaderTarget.muted && clampedDb > -60
          ? { gainDb: clampedDb, muted: false }
          : { gainDb: clampedDb };
      applyMixerTargetPatch(selectedMixerFaderTarget, patch, true);
      return;
    }
    setGainPercent(numeric);
    setMuted(numeric === 0);
    commitStandaloneGain(numeric);
  };

  const toggleMute = () => {
    if (mixer.enabled && selectedMixerFaderTarget) {
      applyMixerTargetPatch(
        selectedMixerFaderTarget,
        { muted: !selectedMixerFaderTarget.muted },
        true
      );
      return;
    }
    if (!isGainEnabled) return;
    if (muted) {
      const restore = lastGainBeforeMute > 0 ? lastGainBeforeMute : 75;
      setMuted(false);
      setGainPercent(restore);
      commitStandaloneGain(restore);
    } else {
      setLastGainBeforeMute(gainPercent > 0 ? gainPercent : 75);
      setMuted(true);
      setGainPercent(0);
      commitStandaloneGain(0);
    }
  };

  const isMixerFaderMode = Boolean(mixer.enabled && selectedMixerFaderTarget);
  const faderMuted = isMixerFaderMode
    ? Boolean(selectedMixerFaderTarget?.muted)
    : muted;
  const faderDisabled = isMixerFaderMode ? false : !isGainEnabled;
  const faderSliderValue = isMixerFaderMode
    ? faderMuted
      ? -60
      : Math.max(-60, Math.min(12, selectedMixerFaderTarget?.gainDb ?? 0))
    : muted
    ? 0
    : gainPercent;
  const displayDb = isMixerFaderMode
    ? formatMixerDbLabel(
        selectedMixerFaderTarget?.gainDb ?? 0,
        Boolean(selectedMixerFaderTarget?.muted)
      )
    : sliderPercentToDbLabel(gainPercent, muted);
  const activeFaderTicks = isMixerFaderMode ? MIXER_DB_TICKS : DB_TICKS;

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
                    const starter = STARTER_PRESETS.find(
                      (p) =>
                        p.graph.id.trim().toLowerCase() ===
                        strip.graphId.trim().toLowerCase()
                    );
                    if (starter) {
                      customizePreset(starter);
                      return;
                    }
                    const g = dashboard.graphs.find(
                      (x) => x.id === strip.graphId
                    );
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
            <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
              <TuneRoundedIcon sx={{ fontSize: 18, color: DECK_COLORS.yellow }} />
              <Typography
                variant="subtitle2"
                sx={{ color: "#f8fafc", fontWeight: 800 }}
              >
                Quick Voice Controls
              </Typography>
              {mixer.enabled && activeMixerFxStrips.length > 1 ? (
                <Box
                  data-testid="macro-channel-selector"
                  sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 0.6 }}
                >
                  {activeMixerFxStrips.map((strip) => {
                    const isSelected = effectiveMacroStrip?.id === strip.id;
                    return (
                      <Chip
                        key={strip.id}
                        clickable
                        size="small"
                        data-testid={`macro-strip-${strip.id}`}
                        label={`${strip.name} • ${strip.graphId}`}
                        onClick={() => setSelectedMacroStripId(strip.id)}
                        sx={{
                          height: 22,
                          fontSize: "0.66rem",
                          fontWeight: 700,
                          bgcolor: isSelected
                            ? "rgba(255, 212, 59, 0.18)"
                            : "#102544",
                          color: isSelected
                            ? DECK_COLORS.yellowLight
                            : "#bfdbfe",
                          border: isSelected
                            ? "1px solid rgba(255, 212, 59, 0.52)"
                            : "1px solid rgba(147, 197, 253, 0.22)",
                          "&:hover": {
                            borderColor: isSelected
                              ? DECK_COLORS.yellow
                              : "#60a5fa",
                          },
                        }}
                      />
                    );
                  })}
                </Box>
              ) : (
                <Chip
                  size="small"
                  label={
                    mixer.enabled && effectiveMacroStrip?.graphId
                      ? `${effectiveMacroStrip.name} • ${activeGraph.id}`
                      : activeGraph.id
                  }
                  sx={{
                    height: 20,
                    fontSize: "0.66rem",
                    fontWeight: 700,
                    bgcolor: "#102544",
                    color: "#bfdbfe",
                    border: "1px solid rgba(147, 197, 253, 0.2)",
                  }}
                />
              )}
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
                  {customGraphs.length}{" "}
                  {customGraphs.length === 1 ? "custom chain" : "custom chains"} ·{" "}
                  {STARTER_PRESETS.length} built-in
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
              <Box
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 0.5,
                  p: 0.35,
                  borderRadius: "9px",
                  bgcolor: "#102544",
                  border: "1px solid rgba(147, 197, 253, 0.16)",
                }}
              >
                {(
                  [
                    { id: "all" as const, label: "All" },
                    {
                      id: "custom" as const,
                      label: `My Chains (${customGraphs.length})`,
                    },
                    {
                      id: "builtin" as const,
                      label: `Built-in (${STARTER_PRESETS.length})`,
                    },
                  ] as const
                ).map((pill) => {
                  const selected = deckFilter === pill.id;
                  return (
                    <Chip
                      key={pill.id}
                      clickable
                      size="small"
                      data-testid={`deck-filter-${pill.id}`}
                      label={pill.label}
                      onClick={() => setDeckFilter(pill.id)}
                      sx={{
                        height: 26,
                        fontSize: "0.72rem",
                        fontWeight: 700,
                        borderRadius: "7px",
                        bgcolor: selected
                          ? "rgba(41, 121, 255, 0.28)"
                          : "transparent",
                        color: selected ? "#f8fafc" : "#94a3b8",
                        border: selected
                          ? "1px solid rgba(96, 165, 250, 0.55)"
                          : "1px solid transparent",
                        "&:hover": {
                          bgcolor: selected
                            ? "rgba(41, 121, 255, 0.35)"
                            : "rgba(147, 197, 253, 0.08)",
                          color: "#f8fafc",
                        },
                      }}
                    />
                  );
                })}
              </Box>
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

          {filteredDecks.length === 0 ? (
            <Paper
              sx={{
                p: 3,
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
                {filterQuery.trim()
                  ? "No matching chains — try clearing your search filter."
                  : "No custom chains yet — customize a built-in preset or create a blank graph."}
              </Typography>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                {filterQuery.trim() ? (
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => setFilterQuery("")}
                    sx={{ textTransform: "none", fontWeight: 700 }}
                  >
                    Clear Search
                  </Button>
                ) : (
                  <>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => setDeckFilter("builtin")}
                      sx={{ textTransform: "none", fontWeight: 700 }}
                    >
                      Browse Built-in
                    </Button>
                    <Button
                      size="small"
                      variant="contained"
                      startIcon={<AddRoundedIcon />}
                      onClick={handleNewGraph}
                      sx={{ textTransform: "none", fontWeight: 700 }}
                    >
                      New Graph
                    </Button>
                  </>
                )}
              </Box>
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
              {filteredDecks.map((item, i) => {
                const { graph } = item;
                const isBuiltIn = item.kind === "builtin";
                const accentColor = isBuiltIn ? item.preset.accentColor : null;
                const running = isGraphRunning(graph);
                const users = getGraphUsers(graph.id);
                const pluginNames = (graph.nodes ?? [])
                  .filter((n) => n.instance?.name)
                  .map((n) => n.instance!.name);
                const visiblePlugins = pluginNames.slice(0, 3);
                const extraCount = pluginNames.length - visiblePlugins.length;

                return (
                  <Paper
                    key={item.key}
                    data-testid={`deck-card-${i}`}
                    sx={{
                      p: 1.75,
                      borderRadius: "14px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 1.05,
                      backgroundColor: running ? "#244c88" : DECK_COLORS.panel,
                      border: running
                        ? "1px solid rgba(34, 197, 94, 0.55)"
                        : `1px solid ${DECK_COLORS.border}`,
                      boxShadow: running
                        ? "0 0 0 1px rgba(34, 197, 94, 0.18), 0 8px 24px rgba(0, 0, 0, 0.3)"
                        : "none",
                      transition:
                        "border-color 0.2s ease, background-color 0.2s ease, box-shadow 0.2s ease",
                      "&:hover": {
                        borderColor: running
                          ? "rgba(34, 197, 94, 0.78)"
                          : accentColor ?? "rgba(96, 165, 250, 0.42)",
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
                        <Box
                          sx={{
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            gap: 0.6,
                            mb: 0.7,
                          }}
                        >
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
                          {isBuiltIn && (
                            <Chip
                              size="small"
                              label="Built-in"
                              sx={{
                                height: "20px",
                                fontSize: "0.62rem",
                                fontWeight: 700,
                                letterSpacing: "0.04em",
                                backgroundColor: alpha(
                                  accentColor ?? DECK_COLORS.yellow,
                                  0.14
                                ),
                                color: "#e2e8f0",
                                border: `1px solid ${alpha(
                                  accentColor ?? DECK_COLORS.yellow,
                                  0.38
                                )}`,
                              }}
                            />
                          )}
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
                        <Box sx={{ display: "flex", alignItems: "center", gap: 0.85, minWidth: 0 }}>
                          {accentColor && (
                            <Box
                              sx={{
                                width: 9,
                                height: 9,
                                borderRadius: "50%",
                                bgcolor: accentColor,
                                boxShadow: running
                                  ? `0 0 8px ${accentColor}`
                                  : "none",
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <Typography
                            variant="h6"
                            noWrap
                            sx={{ color: "#f8fafc", fontWeight: 700 }}
                          >
                            {item.title}
                          </Typography>
                        </Box>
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

                    {isBuiltIn ? (
                      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.35 }}>
                        <Typography
                          variant="caption"
                          sx={{ color: "#cbd5e1", lineHeight: 1.38 }}
                        >
                          {item.preset.tagline}
                        </Typography>
                        <Typography
                          variant="caption"
                          sx={{ color: "#94a3b8", fontSize: "0.67rem" }}
                        >
                          Best for: {item.preset.recommendedFor}
                        </Typography>
                      </Box>
                    ) : (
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
                    )}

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
                        onClick={() =>
                          isBuiltIn ? customizePreset(item.preset) : editGraph(graph)
                        }
                        sx={{
                          borderColor: "rgba(96, 165, 250, 0.3)",
                          color: "#bfdbfe",
                          "&:hover": {
                            borderColor: DECK_COLORS.blueLight,
                            backgroundColor: "rgba(41, 121, 255, 0.14)",
                          },
                        }}
                      >
                        {isBuiltIn ? "Customize" : "Load in Editor"}
                      </Button>

                      {!isBuiltIn && (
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
                      )}
                    </Box>
                  </Paper>
                );
              })}
            </Box>
          )}
        </Box>

        {/* Targetable Mixer / Master Vertical Fader Strip */}
        <Paper
          data-testid="home-level-fader"
          sx={{
            width: isMixerFaderMode ? "118px" : "100px",
            flexShrink: 0,
            borderRadius: "14px",
            backgroundColor: "#122a4d",
            border: `1px solid ${DECK_COLORS.border}`,
            p: 1.35,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 0.75,
            minHeight: "260px",
          }}
        >
          {isMixerFaderMode && selectedMixerFaderTarget ? (
            <Tooltip title={`Level Fader Target: ${selectedMixerFaderTarget.fullLabel}`}>
              <Select
                size="small"
                value={selectedMixerFaderTarget.key}
                onChange={(e) => setFaderTargetKey(String(e.target.value))}
                data-testid="home-fader-target-select"
                aria-label="Fader Target"
                renderValue={(selected) => {
                  const found = mixerFaderOptions.find((o) => o.key === selected);
                  return found ? found.shortLabel : String(selected);
                }}
                sx={{
                  width: "100%",
                  height: 26,
                  bgcolor: "#0d203c",
                  color: "#e2e8f0",
                  fontFamily: "monospace",
                  fontSize: "0.64rem",
                  fontWeight: 800,
                  letterSpacing: "0.06em",
                  borderRadius: "6px",
                  "& .MuiSelect-select": {
                    py: 0.25,
                    pl: 0.75,
                    pr: "20px !important",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  },
                  "& .MuiSelect-icon": {
                    right: 2,
                    fontSize: 15,
                    color: "#93c5fd",
                  },
                  "& .MuiOutlinedInput-notchedOutline": {
                    borderColor: "rgba(147, 197, 253, 0.26)",
                  },
                  "&:hover .MuiOutlinedInput-notchedOutline": {
                    borderColor: "#60a5fa",
                  },
                  "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
                    borderColor: DECK_COLORS.yellow,
                    borderWidth: "1px",
                  },
                }}
                MenuProps={{
                  PaperProps: {
                    sx: {
                      bgcolor: "#102544",
                      border: "1px solid rgba(147, 197, 253, 0.22)",
                      color: "#f8fafc",
                    },
                  },
                }}
              >
                {mixer.buses.length > 0 && (
                  <ListSubheader
                    sx={{
                      bgcolor: "#0d203c",
                      color: "#94a3b8",
                      fontSize: "0.64rem",
                      fontWeight: 800,
                      letterSpacing: "0.08em",
                      lineHeight: "26px",
                    }}
                  >
                    OUTPUT BUSES
                  </ListSubheader>
                )}
                {mixerFaderOptions
                  .filter((o) => o.kind === "bus")
                  .map((opt) => (
                    <MenuItem
                      key={opt.key}
                      value={opt.key}
                      sx={{ fontSize: "0.75rem", py: 0.6 }}
                    >
                      {opt.fullLabel}
                    </MenuItem>
                  ))}
                {mixer.strips.length > 0 && (
                  <ListSubheader
                    sx={{
                      bgcolor: "#0d203c",
                      color: "#94a3b8",
                      fontSize: "0.64rem",
                      fontWeight: 800,
                      letterSpacing: "0.08em",
                      lineHeight: "26px",
                    }}
                  >
                    INPUT CHANNELS
                  </ListSubheader>
                )}
                {mixerFaderOptions
                  .filter((o) => o.kind === "strip")
                  .map((opt) => (
                    <MenuItem
                      key={opt.key}
                      value={opt.key}
                      sx={{ fontSize: "0.75rem", py: 0.6 }}
                    >
                      {opt.fullLabel}
                    </MenuItem>
                  ))}
              </Select>
            </Tooltip>
          ) : (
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
          )}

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
                color: faderMuted
                  ? DECK_COLORS.red
                  : !faderDisabled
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
              columnGap: "10px",
              flexGrow: 1,
              py: 1,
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
              {activeFaderTicks.map((tick) => (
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
              aria-label={
                isMixerFaderMode && selectedMixerFaderTarget
                  ? `${selectedMixerFaderTarget.fullLabel} Gain`
                  : "Gain"
              }
              orientation="vertical"
              min={isMixerFaderMode ? -60 : 0}
              max={isMixerFaderMode ? 12 : 100}
              step={isMixerFaderMode ? 0.5 : 1}
              value={faderSliderValue}
              onChange={onGainChange}
              onChangeCommitted={onGainChanged}
              disabled={faderDisabled}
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
                  backgroundColor: faderMuted
                    ? DECK_COLORS.red
                    : DECK_COLORS.yellow,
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

          <Tooltip
            title={
              isMixerFaderMode && selectedMixerFaderTarget
                ? faderMuted
                  ? `Unmute ${selectedMixerFaderTarget.fullLabel}`
                  : `Mute ${selectedMixerFaderTarget.fullLabel}`
                : faderMuted
                ? "Unmute Master"
                : "Mute Master"
            }
          >
            <span>
              <IconButton
                size="small"
                disabled={faderDisabled}
                onClick={toggleMute}
                aria-label={faderMuted ? "Unmute" : "Mute"}
                sx={{
                  width: "100%",
                  borderRadius: "8px",
                  border: `1px solid ${
                    faderMuted
                      ? "rgba(244, 63, 94, 0.55)"
                      : DECK_COLORS.borderStrong
                  }`,
                  backgroundColor: faderMuted
                    ? "rgba(244, 63, 94, 0.18)"
                    : "rgba(148, 163, 184, 0.08)",
                  color: faderMuted ? DECK_COLORS.red : "#cbd5e1",
                  "&:hover": {
                    backgroundColor: faderMuted
                      ? "rgba(244, 63, 94, 0.28)"
                      : "rgba(148, 163, 184, 0.16)",
                  },
                }}
              >
                {faderMuted ? (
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
