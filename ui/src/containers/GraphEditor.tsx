import { Alert, Box, Paper, Snackbar } from "@mui/material";
import { styled } from "@mui/material/styles";
import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useState, type DragEvent } from "react";
import { shallowEqual, useSelector } from "react-redux";
import ConnectionLine from "../components/graph/ConnectionLine";
import {
  edgeTypeNames,
  edgeTypes,
  idFromConnection,
  NodeEnums,
  nodeTypes,
} from "../components/graph/types";
import GraphToolbar from "../components/GraphToolbar";
import PluginList from "../components/PluginList";
import { deepCopy } from "../core/utils";
import { runGraph } from "../reducers/dashboard";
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
  removeGraphConnection,
  saveGraphToAudioServer,
  setOwnedGraphName,
  toggleGraphNodeLock,
  updateGraphNodePosition,
  updateOwnedGraph,
} from "../reducers/graph";
import {
  addPluginNode,
  listPlugins,
  setPluginFilter,
} from "../reducers/plugins";
import {
  selectDashboard,
  selectDucks,
  selectGraph,
  selectPlugins,
  useAppDispatch,
} from "../store/hooks";
import type {
  FlowGraphEdge,
  FlowGraphNode,
  GraphMessage,
  GraphNodeData,
  PluginInfo,
} from "../types/models";

const StyledGraphEditor = styled(Box)({
  flexGrow: 1,
  padding: "20px",
  height: "100%",
  display: "flex",
  flexDirection: "column",
  gap: "10px",
});

const GraphContent = styled(Box)({
  flexGrow: 1,
  minHeight: 0,
  display: "flex",
  flexDirection: "row",
  gap: "25px",
});

const GraphArea = styled(Box)({
  display: "flex",
  flexGrow: 1,
  minWidth: 0,
});

const GraphWrapper = styled(Paper)({
  flexGrow: 1,
  height: "100%",
  overflow: "hidden",
});

const GraphEditor = () => {
  const ducks = useSelector(selectDucks, shallowEqual);
  const dashboard = useSelector(selectDashboard, shallowEqual);
  const graph = useSelector(selectGraph, shallowEqual);
  const plugins = useSelector(selectPlugins, shallowEqual);
  const dispatch = useAppDispatch();
  const [reactFlowInstance, setReactFlowInstance] = useState<
    ReactFlowInstance<FlowGraphNode, FlowGraphEdge> | null
  >(null);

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

  const onUpdateOwnedGraph = () => {
    void dispatch(
      updateOwnedGraph({
        editGraph: graph.editGraph,
        ownedGraph: graph.ownedGraph,
      })
    );
  };

  const onRunGraph = () => {
    void dispatch(runGraph(graph.editGraph));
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
    void dispatch(
      launchPluginEditor({
        editGraphId: graph.editGraph.id,
        nodeId,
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
      nodeCopy.data.isCurrentGraphRunning = isCurrentGraphRunning;

      if (nodeCopy.type === NodeEnums.Plugin) {
        const instance = plugins.plugins.find(
          (plug) => plug.name === nodeCopy.data.name
        );
        if (instance) {
          nodeCopy.data.instance = instance;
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
    copy.data = { ...copy.data, onRemoveLine };
    return copy;
  });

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

    void dispatch(
      addPluginNode({
        editGraph: graph.editGraph,
        name,
        position,
        updateAudioServer: isCurrentGraphRunning(),
      })
    );
    onUpdateOwnedGraph();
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
        onNameChange={onNameChange}
        saveGraph={onSaveGraph}
        hasMidi={hasMidi()}
        addOrRemoveMidi={addOrRemoveMidi}
        newGraph={onNewGraph}
        onDelete={onDeleteGraph}
      />
      <ReactFlowProvider>
        <GraphContent>
          <GraphArea>
            <GraphWrapper>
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
                onNodeDragStop={onNodeDragStop}
                defaultViewport={{ x: 0, y: 0, zoom: 0.7 }}
              >
                <Background variant={BackgroundVariant.Dots} gap={30} size={1} />
              </ReactFlow>
            </GraphWrapper>
          </GraphArea>
          <Box>
            <PluginList
              plugins={plugins}
              onDragPlugin={onDragPlugin}
              setPluginFilter={(filter) => dispatch(setPluginFilter(filter))}
              refreshPlugins={() => void dispatch(listPlugins())}
            />
          </Box>
        </GraphContent>
      </ReactFlowProvider>
    </StyledGraphEditor>
  );
};

export default GraphEditor;
