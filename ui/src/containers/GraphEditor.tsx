import AddIcon from "@mui/icons-material/Add";
import CableIcon from "@mui/icons-material/Cable";
import { Alert, Box, Button, Chip, Paper, Snackbar, Typography } from "@mui/material";
import { styled } from "@mui/material/styles";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  type NodeChange,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import BuiltinNodeInspector from "../components/BuiltinNodeInspector";
import PluginParamInspector from "../components/PluginParamInspector";
import PublishChainDialog, {
  type PublishChainPayload,
} from "../components/PublishChainDialog";
import ConnectionLine from "../components/graph/ConnectionLine";
import {
  edgeTypeNames,
  edgeTypes,
  graphToProto,
  idFromConnection,
  NodeEnums,
  nodeTypes,
  protoToGraph,
} from "../components/graph/types";
import GraphToolbar from "../components/GraphToolbar";
import PluginList from "../components/PluginList";
import { isCloudAccountsEnabled } from "../config/features";
import { deepCopy, generateId } from "../core/utils";
import { isBuiltinDucksPlugin } from "../data/builtinPlugins";
import { STARTER_PRESETS, type StarterPreset } from "../data/starterPresets";
import {
  runGraph,
  setCurrentlyRunningGraph,
  stopGraph,
  toggleCloudGraphPublished,
  upsertSavedGraph,
} from "../reducers/dashboard";
import {
  addGraphConnection,
  addGraphMessage,
  addMidiNodes,
  copyActiveAbSlot,
  deleteGraph,
  deleteGraphNode,
  deleteMidiNodes,
  dismissGraphMessage,
  launchPluginEditor,
  newGraph,
  redoGraph,
  removeGraphConnection,
  saveGraphToAudioServer,
  setEditGraph,
  setOwnedGraphName,
  setPluginParameter,
  spliceGraphConnections,
  switchAbSlot,
  toggleGraphNodeLock,
  undoGraph,
  updateGraphNodePosition,
  updateOwnedGraph,
} from "../reducers/graph";
import {
  addPluginNode,
  listPlugins,
  setPluginFilter,
} from "../reducers/plugins";
import { updateMixerStrip } from "../reducers/mixer";
import {
  selectAuth,
  selectDashboard,
  selectDucks,
  selectGraph,
  selectMixer,
  selectPlugins,
  selectSettings,
  useAppDispatch,
} from "../store/hooks";
import { services, store } from "../store";
import type {
  AudioGraphProto,
  FlowGraphEdge,
  FlowGraphNode,
  GraphMessage,
  GraphNodeData,
  PluginInfo,
} from "../types/models";

const StyledGraphEditor = styled(Box)({
  flexGrow: 1,
  padding: "16px 20px",
  height: "100%",
  display: "flex",
  flexDirection: "column",
  gap: "12px",
  background: "#16325b",
  boxSizing: "border-box",
});

const GraphContent = styled(Box)({
  flexGrow: 1,
  minHeight: 0,
  display: "flex",
  flexDirection: "row",
  gap: "14px",
});

const GraphArea = styled(Box)({
  display: "flex",
  flexGrow: 1,
  minWidth: 0,
  position: "relative",
});

const GraphWrapper = styled(Paper)({
  flexGrow: 1,
  height: "100%",
  overflow: "hidden",
  position: "relative",
  background: "#102544",
  border: "1px solid rgba(147, 197, 253, 0.18)",
  borderRadius: "10px",
  boxShadow: "inset 0 0 40px rgba(4, 14, 30, 0.42)",
  backgroundImage: "none",
  "@keyframes ducksCableFlow": {
    from: { strokeDashoffset: 48 },
    to: { strokeDashoffset: 0 },
  },
  "& .react-flow__controls": {
    background: "#1d3f73",
    border: "1px solid rgba(147, 197, 253, 0.22)",
    borderRadius: "8px",
    overflow: "hidden",
    boxShadow: "0 6px 16px rgba(4, 14, 30, 0.45)",
  },
  "& .react-flow__controls-button": {
    background: "#1d3f73",
    color: "#dbeafe",
    borderBottom: "1px solid rgba(147, 197, 253, 0.14)",
    fill: "#dbeafe",
  },
  "& .react-flow__controls-button:hover": {
    background: "#244c88",
    color: "#ffd43b",
    fill: "#ffd43b",
  },
  "& .react-flow__controls-button:last-child": {
    borderBottom: "none",
  },
  "& .react-flow__minimap": {
    background: "#0d203c",
    border: "1px solid rgba(147, 197, 253, 0.22)",
    borderRadius: "8px",
    overflow: "hidden",
    boxShadow: "0 6px 16px rgba(4, 14, 30, 0.45)",
  },
  "& .react-flow__attribution": {
    background: "rgba(7, 17, 34, 0.65)",
    color: "#8aa8ce",
    borderRadius: "4px",
  },
});

const getMiniMapNodeColor = (node: FlowGraphNode): string => {
  switch (node.type) {
    case NodeEnums.Plugin:
      return "#ffd43b";
    case NodeEnums.InputMidi:
    case NodeEnums.OutputMidi:
      return "#22c55e";
    default:
      return "#2979ff";
  }
};

const BUILTIN_DEFAULT_NAMES = new Set(
  STARTER_PRESETS.flatMap((p) => [
    p.graph.id.trim().toLowerCase(),
    p.name.trim().toLowerCase(),
  ])
);

function isBuiltInDefaultGraphId(idOrName: string): boolean {
  const normalized = idOrName.trim().toLowerCase();
  return normalized.length > 0 && BUILTIN_DEFAULT_NAMES.has(normalized);
}

function normalizeGraphForComparison(proto: AudioGraphProto): string {
  const nodes = [...(proto.nodes ?? [])]
    .map((n) => ({
      id: n.id,
      type: n.type,
      pluginName: n.instance?.name ?? "",
      state: n.instance?.state ?? "",
      parameters: [...(n.instance?.parameters ?? [])]
        .map((p) => ({
          name: p.name,
          value:
            typeof p.value === "number" && Number.isFinite(p.value)
              ? Math.round(p.value * 10000) / 10000
              : 0,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  const connections = [...(proto.connections ?? [])]
    .map((c) => ({
      from: `${c.from.nodeId}:${c.from.channel}:${Boolean(c.from.isMidi)}`,
      to: `${c.to.nodeId}:${c.to.channel}:${Boolean(c.to.isMidi)}`,
    }))
    .sort((a, b) =>
      a.from === b.from ? a.to.localeCompare(b.to) : a.from.localeCompare(b.from)
    );

  return JSON.stringify({ nodes, connections });
}

const GraphEditor = () => {
  const auth = useSelector(selectAuth, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);
  const dashboard = useSelector(selectDashboard, shallowEqual);
  const graph = useSelector(selectGraph, shallowEqual);
  const mixer = useSelector(selectMixer, shallowEqual);
  const plugins = useSelector(selectPlugins, shallowEqual);
  const settings = useSelector(selectSettings, shallowEqual);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [reactFlowInstance, setReactFlowInstance] = useState<
    ReactFlowInstance<FlowGraphNode, FlowGraphEdge> | null
  >(null);
  const [nodeMeasured, setNodeMeasured] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const [inspectedNodeId, setInspectedNodeId] = useState<string | null>(null);
  const autoLoadedRef = useRef(false);
  const inFlightConnectionsRef = useRef<Set<string>>(new Set());

  const activeMixerStrips = useMemo(
    () => (mixer.enabled ? mixer.strips.filter((s) => Boolean(s.graphId)) : []),
    [mixer.enabled, mixer.strips]
  );

  const mixerStripsUsingEditGraph = useMemo(
    () =>
      activeMixerStrips.filter(
        (s) => graph.editGraph.id !== "" && s.graphId === graph.editGraph.id
      ),
    [activeMixerStrips, graph.editGraph.id]
  );

  const isEditingBuiltInDefault = isBuiltInDefaultGraphId(graph.editGraph.id);

  const pristineBuiltInProto = useMemo(() => {
    if (!isEditingBuiltInDefault) {
      return null;
    }
    const normalizedId = graph.editGraph.id.trim().toLowerCase();
    return (
      STARTER_PRESETS.find(
        (p) =>
          p.graph.id.trim().toLowerCase() === normalizedId ||
          p.name.trim().toLowerCase() === normalizedId
      )?.graph ?? null
    );
  }, [graph.editGraph.id, isEditingBuiltInDefault]);

  const isBuiltInDefaultModified = useMemo(() => {
    if (!isEditingBuiltInDefault || !pristineBuiltInProto) {
      return false;
    }
    return (
      normalizeGraphForComparison(graphToProto(graph.editGraph)) !==
      normalizeGraphForComparison(pristineBuiltInProto)
    );
  }, [graph.editGraph, isEditingBuiltInDefault, pristineBuiltInProto]);

  const loadGraphById = useCallback(
    (graphId: string) => {
      if (!graphId) return;
      // Always load pristine template for built-in defaults so defaults can never be mutated.
      const starter = STARTER_PRESETS.find((p) => p.graph.id === graphId);
      const targetProto =
        starter?.graph ?? dashboard.graphs.find((g) => g.id === graphId);
      if (!targetProto) return;
      dispatch(setEditGraph(protoToGraph(deepCopy(targetProto))));
      dispatch(setOwnedGraphName(starter ? starter.name : targetProto.id));
    },
    [dashboard.graphs, dispatch]
  );

  // If the Patchbay opens empty while a Studio Mixer FX or standalone chain is active,
  // auto-load the active chain so you can inspect and tweak it live right away.
  useEffect(() => {
    if (autoLoadedRef.current || graph.editGraph.nodes.length > 0) {
      return;
    }
    const candidateId =
      activeMixerStrips[0]?.graphId || dashboard.currentlyRunning || "";
    if (!candidateId) {
      return;
    }
    autoLoadedRef.current = true;
    loadGraphById(candidateId);
  }, [
    activeMixerStrips,
    dashboard.currentlyRunning,
    graph.editGraph.nodes.length,
    loadGraphById,
  ]);

  useEffect(() => {
    setInspectedNodeId(null);
  }, [graph.editGraph.id]);

  const onNodesChange = useCallback(
    (changes: NodeChange<FlowGraphNode>[]) => {
      for (const change of changes) {
        if (change.type === "position" && change.position) {
          dispatch(
            updateGraphNodePosition({
              nodeId: change.id,
              position: change.position,
            })
          );
        }
      }
      const dimChanges = changes.filter(
        (
          change
        ): change is NodeChange<FlowGraphNode> & {
          type: "dimensions";
          id: string;
          dimensions: { width: number; height: number };
        } => change.type === "dimensions" && Boolean(change.dimensions)
      );
      if (dimChanges.length === 0) {
        return;
      }
      setNodeMeasured((prev) => {
        let updated = false;
        const next = { ...prev };
        for (const change of dimChanges) {
          const cur = next[change.id];
          if (
            !cur ||
            Math.abs(cur.width - change.dimensions.width) > 0.5 ||
            Math.abs(cur.height - change.dimensions.height) > 0.5
          ) {
            next[change.id] = {
              width: change.dimensions.width,
              height: change.dimensions.height,
            };
            updated = true;
          }
        }
        return updated ? next : prev;
      });
    },
    [dispatch]
  );

  useEffect(() => {
    if (!reactFlowInstance || graph.editGraph.nodes.length === 0) {
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      void reactFlowInstance.fitView({ padding: 0.14, maxZoom: 1 });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [reactFlowInstance, graph.editGraph.id, graph.editGraph.nodes.length]);

  const dismissAlert = (message: GraphMessage) => {
    dispatch(dismissGraphMessage(message.text));
  };

  const hasMidi = () =>
    graph.editGraph.nodes.some((node) => node.type === NodeEnums.InputMidi);

  const hasAudio = () =>
    graph.editGraph.nodes.some((node) => node.type === NodeEnums.InputAudio);

  const isCurrentGraphRunning = () =>
    graph.editGraph.id !== "" &&
    ducks.isRunning &&
    (graph.editGraph.id === dashboard.currentlyRunning ||
      mixerStripsUsingEditGraph.length > 0);

  const isGraphVisuallyLive = () =>
    graph.editGraph.id !== "" &&
    (graph.editGraph.id === dashboard.currentlyRunning ||
      mixerStripsUsingEditGraph.length > 0) &&
    (ducks.isRunning || auth.isDemo);

  const running = isGraphVisuallyLive();
  const liveLabel =
    mixerStripsUsingEditGraph.length > 0
      ? mixerStripsUsingEditGraph.map((s) => s.name).join(", ")
      : undefined;

  // Persist ownedGraph + dashboard.graphs using the latest Redux state (never a stale render closure).
  // Built-in defaults can be auditioned live, but changes never persist unless saved as a new name.
  const persistLatestOwnedGraph = useCallback(() => {
    const latest = store.getState().graph;
    if (!latest.editGraph.id || isBuiltInDefaultGraphId(latest.editGraph.id)) {
      return;
    }
    dispatch(upsertSavedGraph(graphToProto(latest.editGraph)));
    void dispatch(
      updateOwnedGraph({
        editGraph: latest.editGraph,
        ownedGraph: latest.ownedGraph,
      })
    );
  }, [dispatch]);

  // Full graph sync for bulk non-incremental operations (Undo, Redo, inline Splice)
  // that already updated Redux synchronously before calling this.
  const syncLiveGraphFull = useCallback(() => {
    if (!ducks.isRunning) {
      return;
    }
    const latest = store.getState().graph.editGraph;
    if (!latest.id) {
      return;
    }
    const usedByMixer =
      mixer.enabled &&
      mixer.strips.some((s) => Boolean(s.graphId) && s.graphId === latest.id);
    const usedStandalone =
      !mixer.enabled && latest.id === dashboard.currentlyRunning;
    if (!usedByMixer && !usedStandalone) {
      return;
    }
    const proto = graphToProto(latest);
    if (usedByMixer) {
      void services.audio.CreateGraph({ graph: proto });
    } else {
      void services.audio
        .CreateGraph({ graph: proto })
        .then(() => services.audio.EnableGraph({ graph: { id: proto.id } }));
    }
  }, [dashboard.currentlyRunning, ducks.isRunning, mixer.enabled, mixer.strips]);
  const canUndo = (graph.history?.past?.length ?? 0) > 0;
  const canRedo = (graph.history?.future?.length ?? 0) > 0;

  const onUndo = useCallback(() => {
    dispatch(undoGraph());
    syncLiveGraphFull();
    persistLatestOwnedGraph();
  }, [dispatch, persistLatestOwnedGraph, syncLiveGraphFull]);

  const onRedo = useCallback(() => {
    dispatch(redoGraph());
    syncLiveGraphFull();
    persistLatestOwnedGraph();
  }, [dispatch, persistLatestOwnedGraph, syncLiveGraphFull]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) {
          onRedo();
        } else {
          onUndo();
        }
      } else if (key === "y" && !event.shiftKey) {
        event.preventDefault();
        onRedo();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onUndo, onRedo]);

  const onExportGraph = () => {
    try {
      const displayName = graph.ownedGraph.name?.trim() || "Untitled Patch";
      const sanitizedName =
        displayName
          .replace(/[<>:"/\\|?*]/g, "-")
          .replace(/\s+/g, "-")
          .replace(/-+/g, "-")
          .replace(/^-|-$/g, "") || "ducks-patch";
      const payload = JSON.stringify(
        {
          name: displayName,
          graph: graphToProto(graph.editGraph),
        },
        null,
        2
      );
      const blob = new Blob([payload], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${sanitizedName}.ducks`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      dispatch(
        addGraphMessage({
          severity: "success",
          text: `Exported preset: ${sanitizedName}.ducks`,
        })
      );
    } catch {
      dispatch(
        addGraphMessage({
          severity: "error",
          text: "Could not export preset file.",
        })
      );
    }
  };

  const onImportGraph = (file: File) => {
    void (async () => {
      try {
        const text = await file.text();
        const parsed: unknown = JSON.parse(text);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          dispatch(
            addGraphMessage({
              severity: "error",
              text: "Invalid preset file: expected a JSON object.",
            })
          );
          return;
        }
        const parsedObj = parsed as Record<string, unknown>;
        const rawGraph = (
          typeof parsedObj.graph === "object" && parsedObj.graph !== null
            ? parsedObj.graph
            : parsedObj
        ) as Partial<AudioGraphProto>;

        if (
          !rawGraph ||
          !Array.isArray(rawGraph.nodes) ||
          !Array.isArray(rawGraph.connections)
        ) {
          dispatch(
            addGraphMessage({
              severity: "error",
              text: "Invalid preset file: missing nodes or connections array.",
            })
          );
          return;
        }

        const importedProto: AudioGraphProto = {
          id:
            typeof rawGraph.id === "string" && rawGraph.id.trim()
              ? rawGraph.id
              : generateId(),
          nodes: rawGraph.nodes,
          connections: rawGraph.connections,
        };
        const importedName =
          typeof parsedObj.name === "string" && parsedObj.name.trim()
            ? parsedObj.name.trim()
            : file.name.replace(/\.(ducks|json)$/i, "") || "Imported Patch";

        dispatch(upsertSavedGraph(importedProto));
        dispatch(setEditGraph(protoToGraph(importedProto)));
        dispatch(setOwnedGraphName(importedName));
        dispatch(
          addGraphMessage({
            severity: "success",
            text: `Imported preset: ${importedName}`,
          })
        );
      } catch {
        dispatch(
          addGraphMessage({
            severity: "error",
            text: "Failed to parse preset file.",
          })
        );
      }
    })();
  };

  const onRunGraph = () => {
    if (mixer.enabled && ducks.isRunning) {
      const targetStrip =
        mixerStripsUsingEditGraph[0] ??
        mixer.strips.find((s) => s.sourceKind === "MIXER_SOURCE_DEVICE") ??
        mixer.strips[0];
      if (targetStrip && graph.editGraph.id) {
        const proto = graphToProto(graph.editGraph);
        void (async () => {
          await services.audio.CreateGraph({ graph: proto });
          dispatch(
            updateMixerStrip({
              id: targetStrip.id,
              patch: { graphId: proto.id },
            })
          );
          const nextStrips = mixer.strips.map((s) =>
            s.id === targetStrip.id ? { ...s, graphId: proto.id } : s
          );
          await services.audio.SetMixerState({
            state: {
              enabled: mixer.enabled,
              strips: nextStrips,
              buses: mixer.buses,
            },
          });
          dispatch(
            addGraphMessage({
              severity: "success",
              text: `Applied "${proto.id}" live to ${targetStrip.name}`,
            })
          );
        })();
      }
      return;
    }
    if (!ducks.isRunning && !auth.isDemo && window.ducksApi?.process) {
      const proto = graphToProto(graph.editGraph);
      if (proto.id) {
        if (!isBuiltInDefaultGraphId(proto.id)) {
          dispatch(upsertSavedGraph(proto));
        }
        dispatch(setCurrentlyRunningGraph(proto.id));
      }
      services.processRunner.setExecConfig(
        settings.ducks.exe,
        settings.ducks.configPath
      );
      services.processRunner.start();
      return;
    }
    void dispatch(runGraph(graph.editGraph));
  };

  const onStopGraph = () => {
    if (mixer.enabled && mixerStripsUsingEditGraph.length > 0) {
      const clearedIds = new Set(mixerStripsUsingEditGraph.map((s) => s.id));
      for (const s of mixerStripsUsingEditGraph) {
        dispatch(updateMixerStrip({ id: s.id, patch: { graphId: "" } }));
      }
      if (ducks.isRunning) {
        const nextStrips = mixer.strips.map((s) =>
          clearedIds.has(s.id) ? { ...s, graphId: "" } : s
        );
        void services.audio.SetMixerState({
          state: {
            enabled: mixer.enabled,
            strips: nextStrips,
            buses: mixer.buses,
          },
        });
      }
      return;
    }
    void dispatch(stopGraph());
  };

  const onShareGraph = () => {
    try {
      const payload = JSON.stringify(
        {
          name: graph.ownedGraph.name || "Untitled Patch",
          graph: graphToProto(graph.editGraph),
        },
        null,
        2
      );
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(payload).then(
          () => {
            dispatch(
              addGraphMessage({
                severity: "success",
                text: "Graph JSON copied to clipboard.",
              })
            );
          },
          () => {
            dispatch(
              addGraphMessage({
                severity: "error",
                text: "Failed to copy graph JSON to clipboard.",
              })
            );
          }
        );
      } else {
        dispatch(
          addGraphMessage({
            severity: "warning",
            text: "Clipboard API is unavailable in this environment.",
          })
        );
      }
    } catch {
      dispatch(
        addGraphMessage({
          severity: "error",
          text: "Could not serialize graph JSON.",
        })
      );
    }
  };

  const onNameChange = (name: string) => {
    dispatch(setOwnedGraphName(name));
    persistLatestOwnedGraph();
  };

  const handleSaveAsCustomCopy = () => {
    const requestedName = (graph.ownedGraph.name || "").trim();
    if (!requestedName || isBuiltInDefaultGraphId(requestedName)) {
      const suggested = `${graph.editGraph.id} (Custom)`;
      dispatch(setOwnedGraphName(suggested));
      dispatch(
        addGraphMessage({
          severity: "warning",
          text: `Built-in defaults cannot be overwritten. Suggested name "${suggested}" — click Save As Copy again (or type your own name) to save.`,
        })
      );
      return;
    }

    const originalDefaultId = graph.editGraph.id;
    const customProto: AudioGraphProto = {
      ...graphToProto(graph.editGraph),
      id: requestedName,
    };

    dispatch(upsertSavedGraph(customProto));
    dispatch(setEditGraph(protoToGraph(customProto)));
    dispatch(setOwnedGraphName(requestedName));

    void (async () => {
      if (ducks.isRunning) {
        // Restore the untouched built-in default on the engine before uploading the custom copy.
        const pristineDefault = STARTER_PRESETS.find(
          (p) => p.graph.id === originalDefaultId
        )?.graph;
        if (pristineDefault) {
          await services.audio.CreateGraph({ graph: pristineDefault });
        }
        await services.audio.CreateGraph({ graph: customProto });

        if (mixer.enabled && mixerStripsUsingEditGraph.length > 0) {
          const stripIds = new Set(mixerStripsUsingEditGraph.map((s) => s.id));
          for (const s of mixerStripsUsingEditGraph) {
            dispatch(
              updateMixerStrip({ id: s.id, patch: { graphId: requestedName } })
            );
          }
          const nextStrips = mixer.strips.map((s) =>
            stripIds.has(s.id) ? { ...s, graphId: requestedName } : s
          );
          await services.audio.SetMixerState({
            state: {
              enabled: mixer.enabled,
              strips: nextStrips,
              buses: mixer.buses,
            },
          });
        }
      }
      dispatch(
        addGraphMessage({
          severity: "success",
          text: `Saved custom chain "${requestedName}"${
            mixerStripsUsingEditGraph.length > 0
              ? ` and applied to ${mixerStripsUsingEditGraph.map((s) => s.name).join(", ")}`
              : ""
          }.`,
        })
      );
    })();
  };

  const onSaveGraph = () => {
    if (graph.editGraph.id === "") {
      dispatch(
        addGraphMessage({
          severity: "error",
          text: "Graph needs id.",
        })
      );
      return;
    }

    if (isEditingBuiltInDefault) {
      handleSaveAsCustomCopy();
      return;
    }

    if (!ducks.isRunning) {
      dispatch(
        addGraphMessage({
          severity: "error",
          text: "Ducks server isn't running.",
        })
      );
      return;
    }

    void dispatch(saveGraphToAudioServer({ editGraph: graph.editGraph }));
  };

  const onNewGraph = () => {
    if (hasAudio()) {
      return;
    }
    void dispatch(newGraph());
  };

  const addOrRemoveMidi = () => {
    const thunk = hasMidi() ? deleteMidiNodes : addMidiNodes;
    void (async () => {
      await dispatch(
        thunk({
          editGraph: store.getState().graph.editGraph,
          updateAudioServer: isCurrentGraphRunning(),
        })
      );
      persistLatestOwnedGraph();
    })();
  };

  const onDeleteGraph = () => {
    void dispatch(deleteGraph({ ownedGraph: graph.ownedGraph }));
  };

  const onRemoveLine = (id: string) => {
    void (async () => {
      await dispatch(
        removeGraphConnection({
          graph: store.getState().graph.editGraph,
          connectionId: id,
          updateAudioServer: isCurrentGraphRunning(),
        })
      );
      persistLatestOwnedGraph();
    })();
  };

  const onNodeLocked = (nodeId: string, data: GraphNodeData) => {
    dispatch(
      toggleGraphNodeLock({
        nodeId,
        draggable: !data.draggable,
      })
    );
  };

  const isNodePortConnected = (nodeId: string, portId: string): boolean => {
    return graph.editGraph.connections.some(
      (con) =>
        (con.source === nodeId && con.sourceHandle === portId) ||
        (con.target === nodeId && con.targetHandle === portId)
    );
  };

  const isConnectionValid = (data: {
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
  }): boolean => {
    const source = graph.editGraph.nodes.find((node) => node.id === data.source);
    const target = graph.editGraph.nodes.find((node) => node.id === data.target);
    const sourcePort = source?.data.ports.find(
      (port) => port.id === data.sourceHandle
    );
    const targetPort = target?.data.ports.find(
      (port) => port.id === data.targetHandle
    );
    if (!sourcePort || !targetPort) {
      return false;
    }

    const valid = sourcePort.isMidi === targetPort.isMidi;
    if (!valid) {
      dispatch(
        addGraphMessage({
          severity: "warning",
          text: "You cannot connect a midi port to a non-midi port.",
        })
      );
    }
    return valid;
  };

  const onConnect = (connection: {
    source: string | null;
    target: string | null;
    sourceHandle: string | null;
    targetHandle: string | null;
  }) => {
    if (!connection.source || !connection.target) {
      return;
    }
    const edge: FlowGraphEdge = {
      id: idFromConnection({
        source: connection.source,
        target: connection.target,
        sourceHandle: connection.sourceHandle,
        targetHandle: connection.targetHandle,
      }),
      source: connection.source,
      target: connection.target,
      sourceHandle: connection.sourceHandle ?? undefined,
      targetHandle: connection.targetHandle ?? undefined,
      type: edgeTypeNames.custom,
      data: {},
    };

    const latestEditGraph = store.getState().graph.editGraph;
    const alreadyExists = latestEditGraph.connections.some(
      (c) =>
        c.id === edge.id ||
        (c.source === edge.source &&
          c.sourceHandle === edge.sourceHandle &&
          c.target === edge.target &&
          c.targetHandle === edge.targetHandle)
    );
    if (alreadyExists || inFlightConnectionsRef.current.has(edge.id)) {
      return;
    }
    inFlightConnectionsRef.current.add(edge.id);

    void (async () => {
      try {
        await dispatch(
          addGraphConnection({
            editGraph: latestEditGraph,
            connection: edge,
            updateAudioServer: isCurrentGraphRunning(),
          })
        );
        persistLatestOwnedGraph();
      } finally {
        inFlightConnectionsRef.current.delete(edge.id);
      }
    })();
  };

  const onDeleteNode = (node: { id: string }) => {
    if (inspectedNodeId === node.id) {
      setInspectedNodeId(null);
    }
    void (async () => {
      await dispatch(
        deleteGraphNode({
          editGraph: store.getState().graph.editGraph,
          node,
          updateAudioServer: isCurrentGraphRunning(),
        })
      );
      persistLatestOwnedGraph();
    })();
  };

  const onLaunchPluginEditor = (nodeId: string) => {
    const targetNode = graph.editGraph.nodes.find((n) => n.id === nodeId);
    if (targetNode && isBuiltinDucksPlugin(targetNode.data.instance)) {
      setInspectedNodeId((prev) => (prev === nodeId ? null : nodeId));
      return;
    }
    void dispatch(
      launchPluginEditor({
        editGraphId: graph.editGraph.id,
        nodeId,
      })
    );
  };

  const onChangeInspectorParam = (
    nodeId: string,
    paramName: string,
    value: number
  ) => {
    void dispatch(
      setPluginParameter({
        editGraphId: graph.editGraph.id,
        nodeId,
        paramName,
        value,
        updateAudioServer: isCurrentGraphRunning(),
      })
    ).finally(() => {
      persistLatestOwnedGraph();
    });
  };

  const onLoadStarterPreset = (preset: StarterPreset) => {
    // Load a pristine copy without mutating saved user chains; defaults require Save As Copy.
    dispatch(setEditGraph(protoToGraph(deepCopy(preset.graph))));
    dispatch(setOwnedGraphName(preset.name));
    dispatch(
      addGraphMessage({
        severity: "info",
        text: `Loaded built-in default "${preset.name}" — enter a new name and click Save As Copy to keep changes.`,
      })
    );
  };

  const decoratedNodes: FlowGraphNode[] = graph.editGraph.nodes.map(
    (node, index) => {
      const nodeCopy = deepCopy(node);
      nodeCopy.data.index = index;
      nodeCopy.data.onNodeLocked = onNodeLocked;
      nodeCopy.data.isNodePortConnected = isNodePortConnected;
      nodeCopy.data.isConnectionValid = isConnectionValid;
      nodeCopy.data.onConnect = onConnect;
      nodeCopy.data.draggable = Boolean(nodeCopy.draggable);
      nodeCopy.data.isCurrentGraphRunning = isGraphVisuallyLive;
      const measured = nodeMeasured[nodeCopy.id];
      const fallbackWidth = nodeCopy.type === NodeEnums.Plugin ? 260 : 248;
      const fallbackHeight = nodeCopy.type === NodeEnums.Plugin ? 190 : 152;
      nodeCopy.initialWidth = fallbackWidth;
      nodeCopy.initialHeight = fallbackHeight;
      if (measured) {
        nodeCopy.measured = measured;
      }

      if (nodeCopy.type === NodeEnums.Plugin) {
        const instance = plugins.plugins.find(
          (plug) => plug.name === nodeCopy.data.name
        );
        if (instance) {
          // Preserve existing node parameter edits and plugin state blob when merging metadata
          nodeCopy.data.instance = {
            ...instance,
            ...(nodeCopy.data.instance ?? {}),
            parameters:
              nodeCopy.data.instance?.parameters ?? instance.parameters,
            state: nodeCopy.data.instance?.state ?? instance.state,
          };
        }
        nodeCopy.data.deleteNode = onDeleteNode;
        nodeCopy.data.launchPluginEditor = (id: string) =>
          onLaunchPluginEditor(id);
      }

      if (
        nodeCopy.type === NodeEnums.InputAudio ||
        nodeCopy.type === NodeEnums.OutputAudio
      ) {
        nodeCopy.data.device = ducks.currentAudioDevice.name;
      }

      return nodeCopy;
    }
  );

  const decoratedEdges: FlowGraphEdge[] = graph.editGraph.connections.map((c) => {
    const copy = deepCopy(c);
    const sourceNode = graph.editGraph.nodes.find((n) => n.id === copy.source);
    const sourcePort = sourceNode?.data.ports.find(
      (p) => p.id === copy.sourceHandle
    );
    copy.data = {
      ...copy.data,
      onRemoveLine,
      isRunning: running,
      isMidi: Boolean(sourcePort?.isMidi),
    };
    return copy;
  });

  const getNodeCenter = (node: FlowGraphNode): { x: number; y: number } => {
    const dims = nodeMeasured[node.id];
    const halfW = dims ? dims.width / 2 : 125;
    const halfH = dims ? dims.height / 2 : 85;
    return {
      x: node.position.x + halfW,
      y: node.position.y + halfH,
    };
  };

  const findClosestSpliceEdge = (dropPos: {
    x: number;
    y: number;
  }): { sourceId: string; targetId: string } | null => {
    let bestDist = 56;
    let bestPair: { sourceId: string; targetId: string } | null = null;
    const seenPairs = new Set<string>();

    for (const conn of graph.editGraph.connections) {
      const sourceNode = graph.editGraph.nodes.find((n) => n.id === conn.source);
      const targetNode = graph.editGraph.nodes.find((n) => n.id === conn.target);
      if (!sourceNode || !targetNode) {
        continue;
      }
      const sourcePort = sourceNode.data.ports.find(
        (p) => p.id === conn.sourceHandle
      );
      const targetPort = targetNode.data.ports.find(
        (p) => p.id === conn.targetHandle
      );
      if (
        sourcePort?.isMidi ||
        targetPort?.isMidi ||
        conn.sourceHandle?.toLowerCase().includes("midi") ||
        conn.targetHandle?.toLowerCase().includes("midi")
      ) {
        continue;
      }
      const pairKey = `${conn.source}->${conn.target}`;
      if (seenPairs.has(pairKey)) {
        continue;
      }
      seenPairs.add(pairKey);

      const a = getNodeCenter(sourceNode);
      const b = getNodeCenter(targetNode);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1) {
        continue;
      }
      const t = ((dropPos.x - a.x) * dx + (dropPos.y - a.y) * dy) / lenSq;
      if (t < 0.05 || t > 0.95) {
        continue;
      }
      const projX = a.x + t * dx;
      const projY = a.y + t * dy;
      const dist = Math.hypot(dropPos.x - projX, dropPos.y - projY);
      if (dist <= bestDist) {
        bestDist = dist;
        bestPair = { sourceId: conn.source, targetId: conn.target };
      }
    }

    return bestPair;
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const name = event.dataTransfer.getData("application/reactflow");
    if (!name || !reactFlowInstance) {
      return;
    }

    const position = reactFlowInstance.screenToFlowPosition({
      x: event.clientX,
      y: event.clientY,
    });
    const candidateEdge = findClosestSpliceEdge(position);
    const beforeIds = new Set(graph.editGraph.nodes.map((n) => n.id));
    const liveAtDrop = isCurrentGraphRunning();

    void (async () => {
      const result = await dispatch(
        addPluginNode({
          editGraph: graph.editGraph,
          name,
          position,
          updateAudioServer: liveAtDrop,
        })
      );

      if (addPluginNode.fulfilled.match(result)) {
        const afterNodes = store.getState().graph.editGraph.nodes;
        const addedNode = afterNodes.find((n) => !beforeIds.has(n.id));
        if (addedNode && candidateEdge) {
          dispatch(
            spliceGraphConnections({
              sourceId: candidateEdge.sourceId,
              targetId: candidateEdge.targetId,
              newNodeId: addedNode.id,
            })
          );
          dispatch(
            addGraphMessage({
              severity: "success",
              text: `Spliced ${name} inline`,
            })
          );
          if (liveAtDrop) {
            syncLiveGraphFull();
          }
        }
      }
      persistLatestOwnedGraph();
    })();
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  };

  const onNodeDragStop = (_event: unknown, node: FlowGraphNode) => {
    dispatch(
      updateGraphNodePosition({
        nodeId: node.id,
        position: node.position,
      })
    );
    persistLatestOwnedGraph();
  };

  const onDragPlugin = (
    event: DragEvent<HTMLLIElement>,
    plugin: PluginInfo
  ) => {
    event.dataTransfer.setData("application/reactflow", plugin.name);
    event.dataTransfer.effectAllowed = "move";
  };

  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);

  const canPublishGraph =
    isCloudAccountsEnabled() &&
    auth.isLoggedIn &&
    !auth.isOffline &&
    !auth.isDemo &&
    Boolean(auth.token);

  const matchingCloudGraph = useMemo(
    () =>
      dashboard.cloudGraphs.find(
        (g) =>
          (graph.ownedGraph.uuid && g.uuid === graph.ownedGraph.uuid) ||
          (graph.editGraph.id && g.graph?.id === graph.editGraph.id)
      ),
    [dashboard.cloudGraphs, graph.ownedGraph.uuid, graph.editGraph.id]
  );

  const handleTogglePublish = () => {
    setPublishDialogOpen(true);
  };

  const handleSubmitPublishListing = async (payload: PublishChainPayload) => {
    setPublishBusy(true);
    try {
      const localProto = graphToProto(graph.editGraph);
      await dispatch(
        toggleCloudGraphPublished({
          uuid: matchingCloudGraph?.uuid ?? graph.ownedGraph.uuid,
          localGraph: localProto,
          published: payload.published,
          name: payload.name,
          description: payload.description,
          tags: payload.tags,
        })
      ).unwrap();
      dispatch(
        addGraphMessage({
          severity: "success",
          text: payload.published
            ? "Chain published to Discover."
            : "Chain listing saved as private.",
        })
      );
    } finally {
      setPublishBusy(false);
    }
  };

  const handleSwitchAbSlot = (slot: "A" | "B") => {
    dispatch(switchAbSlot(slot));
    const nextGraph = store.getState().graph.editGraph;
    if (isCurrentGraphRunning()) {
      void services.audio.CreateGraph({ graph: graphToProto(nextGraph) });
    }
    dispatch(
      addGraphMessage({
        severity: "info",
        text: `Switched to Compare Slot ${slot}.`,
      })
    );
  };

  const handleCopyAbSlot = () => {
    dispatch(copyActiveAbSlot());
    const active = graph.abCompare?.activeSlot ?? "A";
    dispatch(
      addGraphMessage({
        severity: "success",
        text: `Copied Slot ${active} to Slot ${active === "A" ? "B" : "A"}.`,
      })
    );
  };

  return (
    <StyledGraphEditor data-testid="graph">
      {graph.messages.map((message, i) => (
        <Snackbar
          key={`${message.text}-${i}`}
          open
          autoHideDuration={6000}
          onClose={(_e, reason) => {
            if (reason !== "clickaway") {
              dismissAlert(message);
            }
          }}
        >
          <Alert
            severity={message.severity}
            onClose={() => dismissAlert(message)}
            data-testid={`graph-message-${i}`}
          >
            {message.text}
          </Alert>
        </Snackbar>
      ))}
      <GraphToolbar
        name={graph.ownedGraph.name}
        runGraph={onRunGraph}
        onStopGraph={onStopGraph}
        onShareGraph={onShareGraph}
        canPublish={canPublishGraph}
        isPublished={Boolean(
          matchingCloudGraph?.published ?? graph.ownedGraph.published
        )}
        onTogglePublish={handleTogglePublish}
        isRunning={running}
        liveLabel={liveLabel}
        isBuiltInDefault={isEditingBuiltInDefault}
        isBuiltInDefaultModified={isBuiltInDefaultModified}
        hasGraph={Boolean(graph.editGraph.id)}
        onNameChange={onNameChange}
        saveGraph={onSaveGraph}
        hasMidi={hasMidi()}
        addOrRemoveMidi={addOrRemoveMidi}
        newGraph={onNewGraph}
        onDelete={onDeleteGraph}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
        abSlot={graph.abCompare?.activeSlot ?? "A"}
        onSwitchAbSlot={handleSwitchAbSlot}
        onCopyAbSlot={handleCopyAbSlot}
        onExportGraph={onExportGraph}
        onImportGraph={onImportGraph}
      />
      <PublishChainDialog
        open={publishDialogOpen}
        initialName={
          matchingCloudGraph?.name || graph.ownedGraph.name || graph.editGraph.id
        }
        initialDescription={
          matchingCloudGraph?.description ?? graph.ownedGraph.description ?? ""
        }
        initialTags={
          matchingCloudGraph?.tags ?? graph.ownedGraph.tags ?? []
        }
        initialPublished={Boolean(
          matchingCloudGraph?.published ?? graph.ownedGraph.published ?? true
        )}
        busy={publishBusy}
        onClose={() => setPublishDialogOpen(false)}
        onSubmit={handleSubmitPublishListing}
      />
      {activeMixerStrips.length > 0 && (
        <Box
          data-testid="patchbay-mixer-strip-switcher"
          sx={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 0.75,
            px: 1.5,
            py: 0.75,
            borderRadius: "9px",
            bgcolor: "#102544",
            border: "1px solid rgba(147, 197, 253, 0.16)",
          }}
        >
          <Typography
            variant="caption"
            sx={{
              color: "#94a3b8",
              fontWeight: 800,
              letterSpacing: "0.06em",
              fontSize: "0.66rem",
              mr: 0.5,
            }}
          >
            LIVE MIXER INSERTS:
          </Typography>
          {activeMixerStrips.map((strip) => {
            const isSelected = graph.editGraph.id === strip.graphId;
            return (
              <Chip
                key={strip.id}
                clickable
                size="small"
                data-testid={`load-mixer-fx-${strip.id}`}
                label={`${strip.name} • ${strip.graphId}`}
                onClick={() => loadGraphById(strip.graphId)}
                sx={{
                  height: 24,
                  fontSize: "0.7rem",
                  fontWeight: 700,
                  bgcolor: isSelected
                    ? "rgba(34, 197, 94, 0.18)"
                    : "rgba(41, 121, 255, 0.14)",
                  color: isSelected ? "#4ade80" : "#bfdbfe",
                  border: isSelected
                    ? "1px solid rgba(34, 197, 94, 0.45)"
                    : "1px solid rgba(96, 165, 250, 0.28)",
                  "&:hover": {
                    borderColor: isSelected ? "#4ade80" : "#60a5fa",
                  },
                }}
              />
            );
          })}
        </Box>
      )}
      <ReactFlowProvider>
        <GraphContent>
          <GraphArea>
            <GraphWrapper elevation={0}>
              <ReactFlow
                data-testid="react-flow-drop"
                nodes={decoratedNodes}
                edges={decoratedEdges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                connectionLineComponent={ConnectionLine}
                onConnect={onConnect}
                onDrop={onDrop}
                onDragOver={onDragOver}
                onInit={setReactFlowInstance}
                onNodesChange={onNodesChange}
                onNodeDragStop={onNodeDragStop}
                onNodeClick={(_event, node) => {
                  if (node.type === NodeEnums.Plugin) {
                    setInspectedNodeId(node.id);
                  }
                }}
                onPaneClick={() => setInspectedNodeId(null)}
                minZoom={0.35}
                fitView
                fitViewOptions={{ padding: 0.14, maxZoom: 1 }}
              >
                <Background
                  variant={BackgroundVariant.Dots}
                  gap={28}
                  size={1.2}
                  color="rgba(148, 163, 184, 0.2)"
                />
                <Controls showInteractive={false} />
                <MiniMap
                  nodeColor={getMiniMapNodeColor}
                  nodeStrokeColor="#102544"
                  nodeStrokeWidth={2}
                  maskColor="rgba(7, 11, 18, 0.72)"
                  style={{ width: 196, height: 112 }}
                  pannable
                  zoomable
                />
              </ReactFlow>

              {graph.editGraph.nodes.length === 0 && (
                <Box
                  sx={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    pointerEvents: "none",
                    zIndex: 4,
                    p: 3,
                  }}
                >
                  <Box
                    sx={{
                      pointerEvents: "auto",
                      maxWidth: 400,
                      textAlign: "center",
                      p: 4,
                      borderRadius: "14px",
                      background: "rgba(24, 35, 58, 0.92)",
                      border: "1px dashed rgba(96, 165, 250, 0.35)",
                      boxShadow: "0 18px 40px rgba(2, 6, 23, 0.6)",
                      backdropFilter: "blur(8px)",
                    }}
                  >
                    <Box
                      sx={{
                        width: 48,
                        height: 48,
                        borderRadius: "12px",
                        bgcolor: "rgba(41, 121, 255, 0.14)",
                        border: "1px solid rgba(96, 165, 250, 0.3)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        mb: 2,
                      }}
                    >
                      <CableIcon sx={{ color: "#ffd43b", fontSize: 26 }} />
                    </Box>
                    <Typography
                      variant="h6"
                      sx={{ color: "#f1f5f9", fontWeight: 700, mb: 0.75 }}
                    >
                      Patchbay Ready
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{ color: "#94a3b8", mb: 2.5 }}
                    >
                      Create a new graph or drag a plugin from the rack
                    </Typography>
                    <Button
                      variant="contained"
                      startIcon={<AddIcon />}
                      onClick={onNewGraph}
                      sx={{
                        bgcolor: "#2979ff",
                        color: "#f8fafc",
                        fontWeight: 700,
                        textTransform: "none",
                        borderRadius: "8px",
                        px: 2.5,
                        "&:hover": { bgcolor: "#1d4ed8" },
                      }}
                    >
                      New Graph
                    </Button>
                    <Box sx={{ mt: 2.5, pt: 2, borderTop: "1px solid rgba(148, 163, 184, 0.16)" }}>
                      <Typography
                        variant="caption"
                        sx={{ color: "#94a3b8", display: "block", mb: 1, fontWeight: 600 }}
                      >
                        Or start from a studio preset
                      </Typography>
                      <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 0.75 }}>
                        {STARTER_PRESETS.map((preset) => (
                          <Chip
                            key={preset.id}
                            clickable
                            size="small"
                            label={preset.name}
                            onClick={() => onLoadStarterPreset(preset)}
                            sx={{
                              fontSize: "0.7rem",
                              fontWeight: 700,
                              color: "#f8fafc",
                              bgcolor: "#122a4d",
                              border: `1px solid ${preset.accentColor}66`,
                              "&:hover": {
                                bgcolor: `${preset.accentColor}22`,
                              },
                            }}
                          />
                        ))}
                      </Box>
                    </Box>
                  </Box>
                </Box>
              )}
            </GraphWrapper>
          </GraphArea>
          <Box sx={{ flexShrink: 0, height: "100%", width: 300 }}>
            {(() => {
              const inspectedNode = inspectedNodeId
                ? decoratedNodes.find((n) => n.id === inspectedNodeId)
                : undefined;
              if (
                inspectedNode &&
                isBuiltinDucksPlugin(inspectedNode.data.instance)
              ) {
                return (
                  <BuiltinNodeInspector
                    node={inspectedNode}
                    graphId={graph.editGraph.id}
                    isLive={isCurrentGraphRunning()}
                    onChangeParameter={onChangeInspectorParam}
                    onClose={() => setInspectedNodeId(null)}
                  />
                );
              }
              if (inspectedNode && inspectedNode.type === NodeEnums.Plugin) {
                return (
                  <PluginParamInspector
                    node={inspectedNode}
                    graphId={graph.editGraph.id}
                    isLive={isCurrentGraphRunning()}
                    onChangeParameter={onChangeInspectorParam}
                    onOpenNativeEditor={(id) =>
                      void dispatch(
                        launchPluginEditor({
                          editGraphId: graph.editGraph.id,
                          nodeId: id,
                        })
                      )
                    }
                    onClose={() => setInspectedNodeId(null)}
                  />
                );
              }
              return (
                <PluginList
                  plugins={plugins}
                  onDragPlugin={onDragPlugin}
                  setPluginFilter={(filter) => dispatch(setPluginFilter(filter))}
                  refreshPlugins={() =>
                    void dispatch(listPlugins({ forceRescan: true }))
                  }
                  onBrowsePlugins={() => navigate("/plugins")}
                />
              );
            })()}
          </Box>
        </GraphContent>
      </ReactFlowProvider>
    </StyledGraphEditor>
  );
};

export default GraphEditor;
