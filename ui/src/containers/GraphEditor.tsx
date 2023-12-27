import { Alert, Paper } from "@mui/material";
import Snackbar from "@mui/material/Snackbar";
import { Box, styled } from "@mui/system";
import { useRef, useState } from "react";
import ReactFlow, { Background, ReactFlowProvider } from "react-flow-renderer";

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

import {
  useAppDispatch,
  selectDashboard,
  selectDucks,
  selectGraph,
  selectPlugins,
} from "../store/hooks";
import { useSelector, shallowEqual } from "react-redux";
import {
  dismissGraphMessage,
  newGraph,
  deleteMidiNodes,
  addMidiNodes,
  toggleGraphNodeLock,
  createOwnedGraph,
  updateOwnedGraph,
  setOwnedGraphName,
  addGraphMessage,
  deleteGraph,
  removeGraphConnection,
  addGraphConnection,
  deleteGraphNode,
  launchPluginEditor,
  updateGraphNodePosition,
} from "../reducers/graph";
import {
  addPluginNode,
  setPluginFilter,
  listPlugins,
} from "../reducers/plugins";
import { runGraph } from "../reducers/dashboard";

const StyledGraphEditor = styled(Box)(({ theme }) => ({
  flexGrow: 1,
  padding: "20px",
  height: "100%",
  display: "flex",
  flexDirection: "column",
  gap: "10px",
}));

const GraphContent = styled(Box)(({ theme }) => ({
  flexGrow: 1,
  height: "100%",
  display: "flex",
  flexDirection: "row",
  gap: "25px",
}));

const GraphArea = styled(Box)(({ theme }) => ({
  display: "flex",
  flexGrow: 1,
}));

const GraphWrapper = styled(Paper)(({ theme }) => ({
  flexGrow: 1,
}));

const GraphEditor = () => {
  const ducks = useSelector(selectDucks, shallowEqual);
  const dashboard = useSelector(selectDashboard, shallowEqual);
  const graph = useSelector(selectGraph, shallowEqual);
  const plugins = useSelector(selectPlugins, shallowEqual);
  const dispatch = useAppDispatch();
  const reactFlowWrapper = useRef();

  const dismissAlert = (message) => {
    dispatch(dismissGraphMessage({message}));
  };

  const messages = () => {
    return graph.messages.map((message, i) => {
      return (
        <Snackbar
          key={i + "snack"}
          open={true}
          autoHideDuration={6000}
          onClose={(e, reason) => {
            if (reason !== "clickaway") {
              dismissAlert(message);
            }
          }}
        >
          <Alert
            key={i}
            severity={message.severity}
            onClose={() => {
              dismissAlert(message);
            }}
            data-testid={"graph-message-" + i}
          >
            {message.text}
          </Alert>
        </Snackbar>
      );
    });
  };

  const onRunGraph = () => {
    dispatch(runGraph({editGraph: graph.editGraph}));
  };

  const onUpdateOwnedGraph = () => {
    dispatch(updateOwnedGraph({editGraph: graph.editGraph, ownedGraph: graph.ownedGraph}));
  };
  const onNameChange = (name: string) => {
    dispatch(setOwnedGraphName({name}));
    onUpdateOwnedGraph();
  };

  // makes an api call to our audio server to
  // to store the graph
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

    dispatch(createOwnedGraph({editGraph: graph.editGraph}));
  };

  const hasMidi = () => {
    return graph.editGraph.nodes.some(
      (node) => node.type === NodeEnums.InputMidi
    );
  };

  const isEditGraphRunningGraph = () =>
    graph.editGraph.id === dashboard.currentlyRunning;

  const isAudioServerRunning = () => ducks.isRunning;

  const isCurrentGraphRunning = () =>
    isEditGraphRunningGraph() && isAudioServerRunning();

  const hasAudio = () =>
    graph.editGraph.nodes.some((node) => node.type === NodeEnums.InputAudio);

  const onNewGraph = () => {
    if (hasAudio()) {
      return;
    }

    dispatch(newGraph());
  };

  const addOrRemoveMidi = () => {
    let func = Function.prototype;
    if (hasMidi()) {
      func = deleteMidiNodes;
    } else {
      func = addMidiNodes;
    }

    dispatch(func({graph: graph.editGraph, updateAudioServer: isCurrentGraphRunning()}));

    onUpdateOwnedGraph();
  };

  const onDeleteGraph = () => {
    dispatch(deleteGraph({graph: graph.ownedGraph}));
  };

  const onRemoveLine = (id) => {
    dispatch(
      removeGraphConnection({graph: graph.editGraph, connectionId: id, updateAudioServer: isCurrentGraphRunning()})
    );
    onUpdateOwnedGraph();
  };

  const decorateConnection = (c) => {
    let connectionCopy = deepCopy(c);
    connectionCopy.data.onRemoveLine = onRemoveLine;

    return connectionCopy;
  };

  const onNodeLocked = (id, data) => {
    dispatch(toggleGraphNodeLock({nodeId: id, locked: !data.draggable}));
  };

  const isNodePortConnected = (nodeId, portId) => {
    const { connections } = graph.editGraph;

    return connections.some((con) => {
      return (
        (con.source === nodeId && con.sourceHandle === portId) ||
        (con.target === nodeId && con.targetHandle === portId)
      );
    });
  };

  const isConnectionValid = (data) => {
    const source = graph.editGraph.nodes.find(
      (node) => node.id === data.source
    );
    const target = graph.editGraph.nodes.find(
      (node) => node.id === data.target
    );

    const sourcePort = source.data.ports.find(
      (port) => port.id === data.sourceHandle
    );
    const targetPort = target.data.ports.find(
      (port) => port.id === data.targetHandle
    );

    // a connection is valid if either both ports are midi
    // or both ports arent. You cannot connect a midi port
    // to a non-midi port.
    let isValid =
      (sourcePort.isMidi && targetPort.isMidi) ||
      (!sourcePort.isMidi && !targetPort.isMidi);

    if (!isValid) {
      dispatch(
        addGraphMessage({
          severity: "warning",
          text: "You cannot connect a midi port to a non-midi port.",
        })
      );
    }

    return isValid;
  };

  const generateConnection = (connection) => ({
    ...connection,
    id: idFromConnection(connection),
    type: edgeTypeNames.custom,
    data: {},
  });

  const onConnect = (connection) => {
    dispatch(
      addGraphConnection({
        editGraph: graph.editGraph,
        connection: generateConnection(connection),
        updateAudioServer: isCurrentGraphRunning()
  })
    );

    onUpdateOwnedGraph();
  };

  const onDeleteNode = (node) => {
    dispatch(deleteGraphNode({editGraph: graph.editGraph, node, updateAudioServer: isCurrentGraphRunning()}));

    onUpdateOwnedGraph();
  };

  const onLaunchPluginEditor = (id, data) => {
    dispatch(launchPluginEditor({ graph, id }));
  };

  const decorateNode = (node, index) => {
    let nodeCopy = deepCopy(node);
    nodeCopy.data.index = index;
    nodeCopy.data.onNodeLocked = onNodeLocked;
    nodeCopy.data.isNodePortConnected = isNodePortConnected;
    nodeCopy.data.isConnectionValid = isConnectionValid;
    nodeCopy.data.onConnect = onConnect;
    nodeCopy.data.draggable = nodeCopy.draggable;
    nodeCopy.data.isCurrentGraphRunning = isCurrentGraphRunning;

    if (nodeCopy.type === NodeEnums.Plugin) {
      let instance = plugins.plugins.find(
        (plug) => plug.name === nodeCopy.data.name
      );
      if (typeof instance !== "undefined") {
        nodeCopy.data.instance = instance;
      }
      nodeCopy.data.deleteNode = onDeleteNode;
      nodeCopy.data.launchPluginEditor = onLaunchPluginEditor;
    }

    if ([NodeEnums.InputAudio, NodeEnums.OutputAudio].includes(nodeCopy.type)) {
      nodeCopy.data.device = ducks.currentAudioDevice.name;
    }

    return nodeCopy;
  };

  const getElements = () => {
    let g = graph.editGraph;
    let nodes = g.nodes.map(decorateNode);
    let connections = g.connections.map(decorateConnection);
    return {nodes, connections};
  };

  const onNewDrop = (event) => {
    event.preventDefault();
    const name = event.dataTransfer.getData("application/reactflow");

    const position = getPositionFromDrop(event);

    dispatch(
      addPluginNode({
        editGraph: graph.editGraph, name, position, 
        updateAudioServer: isCurrentGraphRunning()})
    );

    onUpdateOwnedGraph();
  };

  const getPositionFromDrop = (event) => {
    const reactFlowBounds = reactFlowWrapper.current.getBoundingClientRect();
    return reactFlowInstance.project({
      x: event.clientX - reactFlowBounds.left,
      y: event.clientY - reactFlowBounds.top,
    });
  };
  const [reactFlowInstance, setReactFlowInstance] = useState();

  const onFlowLoad = (r) => {
    setReactFlowInstance(r);
  };
  const onDragOver = (event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  };
  const onNodeDragStop = (event, node) => {
    console.log("onNodeDragStop called");
    dispatch(updateGraphNodePosition({node, position: node.position}));
  };
  const onDragPlugin = (event, plugin) => {
    event.dataTransfer.setData("application/reactflow", plugin.name);
    event.dataTransfer.effectAllowed = "move";
  };

  const onSetPluginFilter = (filter) => {
    dispatch(setPluginFilter(filter));
  };
  const onListPlugins = () => {
    dispatch(listPlugins());
  };

  const {nodes, connections} = getElements();
  return (
    <StyledGraphEditor data-testid="graph">
      {messages()}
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
            <GraphWrapper ref={reactFlowWrapper}>
              <ReactFlow
                data-testid="react-flow-drop"
                nodes={nodes}
                edges={connections}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                connectionLineComponent={ConnectionLine}
                onDrop={onNewDrop}
                onDragOver={onDragOver}
                onLoad={onFlowLoad}
                onNodeDragStop={onNodeDragStop}
                defaultZoom={0.7}
              >
                <Background variant="dots" gap={30} size={1} />
              </ReactFlow>
            </GraphWrapper>
          </GraphArea>
          <Box>
            <PluginList
              plugins={plugins}
              onDragPlugin={onDragPlugin}
              setPluginFilter={onSetPluginFilter}
              refreshPlugins={onListPlugins}
            />
          </Box>
        </GraphContent>
      </ReactFlowProvider>
    </StyledGraphEditor>
  );
};

export default GraphEditor;
