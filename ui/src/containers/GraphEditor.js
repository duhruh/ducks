import { Alert, Paper } from "@mui/material";
import Snackbar from "@mui/material/Snackbar";
import { Box, styled } from "@mui/system";
import { Component, createRef } from "react";
import ReactFlow, { Background, ReactFlowProvider } from "react-flow-renderer";
import { connect } from "react-redux";
import { withRouter } from "react-router-dom";
import {
  addGraphConnection,
  addGraphMessage,
  addGraphNode,
  addMidiNodes,
  addPluginNode,
  createOwnedGraph,
  deleteGraph,
  deleteGraphNode,
  deleteMidiNodes,
  deleteOwnedGraph,
  dismissGraphMessage,
  listPlugins,
  newGraph,
  removeGraphConnection,
  runGraph,
  setCurrentlyRunningGraph,
  setOwnedGraph,
  setOwnedGraphName,
  setPluginFilter,
  setPlugins,
  toggleGraphNodeLock,
  updateGraphId,
  updateGraphNodePosition,
  updateOwnedGraph,
  updatePlugin,
} from "../actions";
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
import { withServices } from "../providers/serviceContext";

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

class GraphEditor extends Component {
  state = {
    elevated: false,
    reactFlowInstance: null,
  };

  constructor(props) {
    super(props);
    this.reactFlowWrapper = createRef();
  }

  onFlowLoad = (reactFlowInstance) => {
    this.setState({ reactFlowInstance });
  };
  onNodeDragStop = (event, node) => {
    console.log("onNodeDragStop called");
    this.props.updateGraphNodePosition(node, node.position);
  };

  getPositionFromDrop = (event) => {
    const reactFlowBounds =
      this.reactFlowWrapper.current.getBoundingClientRect();
    return this.state.reactFlowInstance.project({
      x: event.clientX - reactFlowBounds.left,
      y: event.clientY - reactFlowBounds.top,
    });
  };

  onNewDrop = (event) => {
    event.preventDefault();
    const name = event.dataTransfer.getData("application/reactflow");

    const position = this.getPositionFromDrop(event);

    this.props.addPluginNode(
      this.props.graph.editGraph,
      name,
      position,
      this.isCurrentGraphRunning()
    );
    this.updateOwnedGraph();
  };

  onDragOver = (event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  };
  onDragPlugin = (event, plugin) => {
    event.dataTransfer.setData("application/reactflow", plugin.name);
    event.dataTransfer.effectAllowed = "move";
  };
  // generatePlugins = () => {
  //   let plugins = this.props.plugins.plugins;
  //   if (this.props.plugins.filter !== "") {
  //     plugins = this.props.plugins.plugins.filter((x) =>
  //       x.descriptiveName
  //         .toLowerCase()
  //         .includes(this.props.plugins.filter.toLowerCase())
  //     );
  //   }
  //   const onDragPlugin = this.onDragPlugin;
  //   return plugins.map((plugin, i) => {
  //     return (
  //       <ListItem key={i} onDragStart={(event) => onDragPlugin(event, plugin)}>
  //         {plugin.descriptiveName}
  //       </ListItem>
  //     );
  //   });
  // };
  onNodeLocked = (id, data) => {
    this.props.toggleGraphNodeLock(id, !data.draggable);
  };
  isNodePortConnected = (nodeId, portId) => {
    const { connections } = this.props.graph.editGraph;

    return connections.some((con) => {
      return (
        (con.source === nodeId && con.sourceHandle === portId) ||
        (con.target === nodeId && con.targetHandle === portId)
      );
    });
  };
  isConnectionValid = (data) => {
    const source = this.props.graph.editGraph.nodes.find(
      (node) => node.id === data.source
    );
    const target = this.props.graph.editGraph.nodes.find(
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
      this.props.addGraphMessage({
        severity: "warning",
        text: "You cannot connect a midi port to a non-midi port.",
      });
    }

    return isValid;
  };

  generateConnection = (connection) => ({
    ...connection,
    id: idFromConnection(connection),
    type: edgeTypeNames.custom,
    data: {},
  });
  onConnect = (connection) => {
    this.props.addGraphConnection(
      this.props.graph.editGraph,
      this.generateConnection(connection),
      this.isCurrentGraphRunning()
    );

    this.updateOwnedGraph();
  };
  onDeleteNode = (node) => {
    this.props.deleteGraphNode(
      this.props.graph.editGraph,
      node,
      this.isCurrentGraphRunning()
    );

    this.updateOwnedGraph();
  };
  onRemoveLine = (id) => {
    this.props.removeGraphConnection(
      this.props.graph.editGraph,
      id,
      this.isCurrentGraphRunning()
    );
    this.updateOwnedGraph();
  };
  onNewGraph = () => {
    if (this.hasAudio()) {
      return;
    }

    this.props.newGraph();
  };

  hasMidi = () => {
    return this.props.graph.editGraph.nodes.some(
      (node) => node.type === NodeEnums.InputMidi
    );
  };
  hasAudio = () =>
    this.props.graph.editGraph.nodes.some(
      (node) => node.type === NodeEnums.InputAudio
    );

  isCurrentGraphRunning = () =>
    this.isEditGraphRunningGraph() && this.isAudioServerRunning();

  isEditGraphRunningGraph = () =>
    this.props.graph.editGraph.id === this.props.dashboard.currentlyRunning;

  isAudioServerRunning = () => this.props.ducks.isRunning;

  onDeleteGraph = () => {
    this.props.deleteGraph(this.props.graph.ownedGraph);
  };
  onDoneEditingPlugin = (e, res) => {
    this.props.services.audio.DoneEditPlugin();
  };
  launchPluginEditor = (id, data) => {
    const [x, y] = this.props.services.window.getPosition();

    const audioService = this.props.services.audio;

    audioService.registerEditPluginStreams({
      response: this.onDoneEditingPlugin,
    });
    audioService.EditPlugin({
      nodeId: [this.props.graph.editGraph.id, id].join("."),
      position: { x, y },
    });
  };

  decorateNode = (node, index) => {
    const {
      onNodeLocked,
      isNodePortConnected,
      isConnectionValid,
      onConnect,
      onDeleteNode,
      launchPluginEditor,
    } = this;

    let nodeCopy = deepCopy(node);
    nodeCopy.data.index = index;
    nodeCopy.data.onNodeLocked = onNodeLocked;
    nodeCopy.data.isNodePortConnected = isNodePortConnected;
    nodeCopy.data.isConnectionValid = isConnectionValid;
    nodeCopy.data.onConnect = onConnect;
    nodeCopy.data.draggable = nodeCopy.draggable;
    nodeCopy.data.isCurrentGraphRunning = this.isCurrentGraphRunning;

    if (nodeCopy.type === NodeEnums.Plugin) {
      let instance = this.props.plugins.plugins.find(
        (plug) => plug.name === nodeCopy.data.name
      );
      if (typeof instance !== "undefined") {
        nodeCopy.data.instance = instance;
      }
      nodeCopy.data.deleteNode = onDeleteNode;
      nodeCopy.data.launchPluginEditor = launchPluginEditor;
    }

    if ([NodeEnums.InputAudio, NodeEnums.OutputAudio].includes(nodeCopy.type)) {
      nodeCopy.data.device = this.props.ducks.currentAudioDevice.name;
    }

    return nodeCopy;
  };

  decorateConnection = (c) => {
    let connectionCopy = deepCopy(c);
    connectionCopy.data.onRemoveLine = this.onRemoveLine;

    return connectionCopy;
  };

  getElements = () => {
    let graph = this.props.graph.editGraph;
    let nodes = graph.nodes.map(this.decorateNode);
    let connections = graph.connections.map(this.decorateConnection);
    return nodes.concat(connections);
  };

  dismissAlert = (message) => {
    this.props.dismissGraphMessage(message);
  };

  // makes an api call to our audio server to
  // to store the graph
  saveGraph = () => {
    if (this.props.graph.editGraph.id === "") {
      this.props.addGraphMessage({
        severity: "error",
        text: "Graph needs id.",
      });
      return;
    }

    if (!this.props.ducks.isRunning) {
      this.props.addGraphMessage({
        severity: "error",
        text: "Ducks server isn't running.",
      });
      return;
    }

    this.props.createOwnedGraph(this.props.graph.editGraph);
  };
  runGraph = () => {
    this.props.runGraph(this.props.graph.editGraph);
  };

  messages = () => {
    const { dismissAlert } = this;
    return this.props.graph.messages.map((message, i) => {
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

  addOrRemoveMidi = () => {
    let func = Function.prototype;
    if (this.hasMidi()) {
      func = this.props.deleteMidiNodes;
    } else {
      func = this.props.addMidiNodes;
    }

    func(this.props.graph.editGraph, this.isCurrentGraphRunning());

    this.updateOwnedGraph();
  };

  updateOwnedGraph = () => {
    this.props.updateOwnedGraph(
      this.props.graph.editGraph,
      this.props.graph.ownedGraph
    );
  };

  // deleteOwnedGraph = () => {
  //   this.props.deleteOwnedGraph(this.props.graph.ownedGraph);
  // };
  setOwnedGraphName = (name) => {
    this.props.setOwnedGraphName(name);
    this.updateOwnedGraph();
  };
  render() {
    return (
      <StyledGraphEditor data-testid="graph">
        {this.messages()}
        <GraphToolbar
          name={this.props.graph.ownedGraph.name}
          runGraph={this.runGraph}
          onNameChange={this.setOwnedGraphName}
          saveGraph={this.saveGraph}
          hasMidi={this.hasMidi()}
          addOrRemoveMidi={this.addOrRemoveMidi}
          newGraph={this.onNewGraph}
          onDelete={this.onDeleteGraph}
        />
        <ReactFlowProvider>
          <GraphContent>
            <GraphArea>
              <GraphWrapper ref={this.reactFlowWrapper}>
                <ReactFlow
                  data-testid="react-flow-drop"
                  elements={this.getElements()}
                  nodeTypes={nodeTypes}
                  edgeTypes={edgeTypes}
                  connectionLineComponent={ConnectionLine}
                  onDrop={this.onNewDrop}
                  onDragOver={this.onDragOver}
                  onLoad={this.onFlowLoad}
                  onNodeDragStop={this.onNodeDragStop}
                  defaultZoom={0.7}
                >
                  <Background variant="dots" gap={30} size={1} />
                </ReactFlow>
              </GraphWrapper>
            </GraphArea>
            <Box>
              <PluginList
                plugins={this.props.plugins}
                onDragPlugin={this.onDragPlugin}
                setPluginFilter={this.props.setPluginFilter}
                refreshPlugins={this.props.listPlugins}
              />
            </Box>
          </GraphContent>
        </ReactFlowProvider>
      </StyledGraphEditor>
    );
  }
}

const mapDispatchToProps = {
  listPlugins,
  setOwnedGraphName,
  setOwnedGraph,
  setCurrentlyRunningGraph,
  updatePlugin,
  updateGraphId,
  deleteGraphNode,
  updateGraphNodePosition,
  addGraphNode,
  removeGraphConnection,
  addGraphConnection,
  setPluginFilter,
  setPlugins,
  toggleGraphNodeLock,
  addGraphMessage,
  dismissGraphMessage,
  newGraph,
  runGraph,
  deleteGraph,
  updateOwnedGraph,
  addPluginNode,
  deleteOwnedGraph,
  createOwnedGraph,
  addMidiNodes,
  deleteMidiNodes,
};
const mapStateToProps = (state) => {
  // console.log(state.graph);
  return {
    plugins: state.plugins,
    graph: state.graph,
    ducks: state.ducks,
    dashboard: state.dashboard,
  };
};

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(withRouter(withServices(GraphEditor)));
