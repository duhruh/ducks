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
import { useCallback, useEffect, useState, type DragEvent } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import BuiltinNodeInspector from "../components/BuiltinNodeInspector";
import PluginParamInspector from "../components/PluginParamInspector";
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
import { deepCopy, generateId } from "../core/utils";
import { isBuiltinDucksPlugin } from "../data/builtinPlugins";
import { STARTER_PRESETS, type StarterPreset } from "../data/starterPresets";
import {
  runGraph,
  setCurrentlyRunningGraph,
  stopGraph,
  upsertSavedGraph,
} from "../reducers/dashboard";
import {
  addGraphConnection,
  addGraphMessage,
  addMidiNodes,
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
import {
  selectAuth,
  selectDashboard,
  selectDucks,
  selectGraph,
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

const GraphEditor = () => {
  const auth = useSelector(selectAuth, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);
  const dashboard = useSelector(selectDashboard, shallowEqual);
  const graph = useSelector(selectGraph, shallowEqual);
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
    graph.editGraph.id === dashboard.currentlyRunning &&
    ducks.isRunning;

  const isGraphVisuallyLive = () =>
    graph.editGraph.id !== "" &&
    graph.editGraph.id === dashboard.currentlyRunning &&
    (ducks.isRunning || auth.isDemo);

  const running = isGraphVisuallyLive();
  const canUndo = (graph.history?.past?.length ?? 0) > 0;
  const canRedo = (graph.history?.future?.length ?? 0) > 0;

  const onUndo = useCallback(() => {
    dispatch(undoGraph());
  }, [dispatch]);

  const onRedo = useCallback(() => {
    dispatch(redoGraph());
  }, [dispatch]);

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

  const onUpdateOwnedGraph = () => {
    void dispatch(
      updateOwnedGraph({
        editGraph: graph.editGraph,
        ownedGraph: graph.ownedGraph,
      })
    );
  };

  const onRunGraph = () => {
    if (!ducks.isRunning && !auth.isDemo && window.ducksApi?.process) {
      const proto = graphToProto(graph.editGraph);
      if (proto.id) {
        dispatch(upsertSavedGraph(proto));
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
    onUpdateOwnedGraph();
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
    void dispatch(
      thunk({
        editGraph: graph.editGraph,
        updateAudioServer: isCurrentGraphRunning(),
      })
    );
    onUpdateOwnedGraph();
  };

  const onDeleteGraph = () => {
    void dispatch(deleteGraph({ ownedGraph: graph.ownedGraph }));
  };

  const onRemoveLine = (id: string) => {
    void dispatch(
      removeGraphConnection({
        graph: graph.editGraph,
        connectionId: id,
        updateAudioServer: isCurrentGraphRunning(),
      })
    );
    onUpdateOwnedGraph();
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

    void dispatch(
      addGraphConnection({
        editGraph: graph.editGraph,
        connection: edge,
        updateAudioServer: isCurrentGraphRunning(),
      })
    );
    onUpdateOwnedGraph();
  };

  const onDeleteNode = (node: { id: string }) => {
    if (inspectedNodeId === node.id) {
      setInspectedNodeId(null);
    }
    void dispatch(
      deleteGraphNode({
        editGraph: graph.editGraph,
        node,
        updateAudioServer: isCurrentGraphRunning(),
      })
    );
    onUpdateOwnedGraph();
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
    );
  };

  const onLoadStarterPreset = (preset: StarterPreset) => {
    dispatch(upsertSavedGraph(preset.graph));
    dispatch(setEditGraph(protoToGraph(preset.graph)));
    dispatch(setOwnedGraphName(preset.name));
    dispatch(
      addGraphMessage({
        severity: "success",
        text: `Loaded preset: ${preset.name}`,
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
            const updatedProto = graphToProto(store.getState().graph.editGraph);
            void services.audio
              .CreateGraph({ graph: updatedProto })
              .then(() =>
                services.audio.EnableGraph({ graph: { id: updatedProto.id } })
              );
          }
        }
      }
      const latestGraph = store.getState().graph;
      void dispatch(
        updateOwnedGraph({
          editGraph: latestGraph.editGraph,
          ownedGraph: latestGraph.ownedGraph,
        })
      );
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
  };

  const onDragPlugin = (
    event: DragEvent<HTMLLIElement>,
    plugin: PluginInfo
  ) => {
    event.dataTransfer.setData("application/reactflow", plugin.name);
    event.dataTransfer.effectAllowed = "move";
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
        isRunning={running}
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
        onExportGraph={onExportGraph}
        onImportGraph={onImportGraph}
      />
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
