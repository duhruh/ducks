import { v4 as uuid } from "uuid";
import { getAudioNodes, getMidiNodes } from "../components/graph/types";
import Serializer from "../core/Serializer";
import { services } from "../services/configureServices";

const serializer = new Serializer();

export const WINDOW_MAXIMIZE = "WINDOW_MAXIMIZE";
export const windowMaximize = () => {
  return {
    type: WINDOW_MAXIMIZE,
  };
};

export const WINDOW_RESTORE = "WINDOW_RESTORE";
export const windowRestore = () => {
  return {
    type: WINDOW_RESTORE,
  };
};

export const SETTINGS_DUCKS_LOG_ADDED = "SETTINGS_DUCKS_LOG_ADDED";
export const addDucksLog = (line) => {
  return {
    type: SETTINGS_DUCKS_LOG_ADDED,
    line,
  };
};

export const SETTINGS_DUCKS_CLEAR_LOGS = "SETTINGS_DUCKS_CLEAR_LOGS";
export const clearDucksLogs = () => {
  return {
    type: SETTINGS_DUCKS_CLEAR_LOGS,
  };
};

export const DUCKS_SET_AUDIO_DEVICES = "DUCKS_SET_AUDIO_DEVICES";
export const setAudioDevices = (devices) => {
  return {
    type: DUCKS_SET_AUDIO_DEVICES,
    devices,
  };
};

export const DUCKS_SET_AUDIO_DEVICE = "DUCKS_SET_AUDIO_DEVICE";
export const setAudioDevice = (device) => {
  return {
    type: DUCKS_SET_AUDIO_DEVICE,
    device,
  };
};

export const PLUGINS_SET_FILTER = "PLUGINS_SET_FILTER";
export const setPluginFilter = (filter) => {
  return {
    type: PLUGINS_SET_FILTER,
    filter,
  };
};
export const PLUGINS_SET_PLUGINS = "PLUGINS_SET_PLUGINS";
export const setPlugins = (plugins) => {
  return {
    type: PLUGINS_SET_PLUGINS,
    plugins,
  };
};

// export const PLUGINS_LIST_PLUGINS = "PLUGINS_LIST_PLUGINS";
export const listPlugins = () => (dispatch) => {
  services.ducks.ListPlugins().then((response) => {
    dispatch(setPlugins(response.plugins));
  });
};

export const PLUGINS_TOGGLE_ELEVATED_SEARCH = "PLUGINS_TOGGLE_ELEVATED_SEARCH";
export const toggleElevatedSearch = (elevated) => {
  return {
    type: PLUGINS_TOGGLE_ELEVATED_SEARCH,
    elevated,
  };
};

export const addMidiNodes =
  (editGraph, updateAudioServer) => async (dispatch) => {
    const nodes = getMidiNodes();

    nodes.map(async (n) => {
      dispatch(addGraphNode(n));
      if (updateAudioServer) {
        await services.audio.AddNode({
          graph: { id: editGraph.id },
          node: serializer.generateNodeProto(n),
        });
      }
    });
  };
export const deleteMidiNodes =
  (editGraph, updateAudioServer) => async (dispatch) => {
    const nodes = getMidiNodes();

    nodes.map((n) =>
      deleteGraphNode(editGraph, n, updateAudioServer)(dispatch)
    );
  };
export const GRAPH_ADD_PLUGIN_NODE = "GRAPH_ADD_PLUGIN_NODE";
export const addPluginNode =
  (editGraph, name, position, updateAudioServer) => async (dispatch) => {
    let response = await services.audio.DescribePlugin({ name });
    dispatch(_updatePlugin(response.plugin));

    let node = serializer.generatePluginNode({
      id: uuid(),
      instance: response.plugin,
      position,
    });
    node.data.name = response.plugin.name;
    node.draggable = true;

    dispatch(addGraphNode(node));

    if (updateAudioServer) {
      await services.audio.AddNode({
        graph: { id: editGraph.id },
        node: serializer.generateNodeProto(node),
      });
    }
  };
export const GRAPH_ADD_NODE = "GRAPH_ADD_NODE";
export const addGraphNode = (node) => {
  return {
    type: GRAPH_ADD_NODE,
    node,
  };
};

// export const addMidiNodes = (ownedGraph, editGraph) => (dispatch) => {
//   const nodes = getMidiNodes();
//   nodes.map((n) => dispatch(addGraphNode(n)));
// };

export const GRAPH_DELETE_NODE = "GRAPH_DELETE_NODE";
export const deleteGraphNode =
  (editGraph, node, updateAudioServer) => async (dispatch) => {
    editGraph.connections
      .filter((c) => c.source === node.id || c.target === node.id)
      .map((c) =>
        removeGraphConnection(editGraph, c.id, updateAudioServer)(dispatch)
      );

    dispatch({
      type: GRAPH_DELETE_NODE,
      node,
    });

    if (updateAudioServer) {
      await services.ducks.DeleteNode({
        graph: { id: editGraph.id },
        node: serializer.generateNodeProto(node),
      });
    }
  };
export const GRAPH_DELETE_OWNED_GRAPH = "GRAPH_DELETE_OWNED_GRAPH";
export const GRAPH_DELETE_EDIT_GRAPH = "GRAPH_DELETE_EDIT_GRAPH";
export const deleteGraph = (graph) => async (dispatch) => {
  dispatch({ type: GRAPH_DELETE_EDIT_GRAPH });
  dispatch({ type: GRAPH_DELETE_OWNED_GRAPH });

  services.graph.deleteGraph({ "graph.uuid": graph.uuid });
};

export const GRAPH_UPDATE_NODE_POSITION = "GRAPH_UPDATE_NODE_POSITION";
export const updateGraphNodePosition = (node, position) => {
  return {
    type: GRAPH_UPDATE_NODE_POSITION,
    node,
    position,
  };
};

export const DUCKS_TOGGLE_IS_RUNNING = "DUCKS_TOGGLE_IS_RUNNING";
export const toggleDucksIsRunning = (running) => {
  return {
    type: DUCKS_TOGGLE_IS_RUNNING,
    running,
  };
};

export const DUCKS_TOGGLE_IS_STARTED = "DUCKS_TOGGLE_IS_STARTED";
export const toggleDucksIsStarted = (started) => {
  return {
    type: DUCKS_TOGGLE_IS_STARTED,
    started,
  };
};

export const GRAPH_SET_NODE_LOCK = "GRAPH_SET_NODE_LOCK";
export const toggleGraphNodeLock = (nodeId, locked) => {
  return {
    type: GRAPH_SET_NODE_LOCK,
    nodeId,
    locked,
  };
};

export const GRAPH_DISMISS_MESSAGE = "GRAPH_DISMISS_MESSAGE";
export const dismissGraphMessage = (message) => {
  return {
    type: GRAPH_DISMISS_MESSAGE,
    message,
  };
};

export const GRAPH_ADD_MESSAGE = "GRAPH_ADD_MESSAGE";
export const addGraphMessage = (message) => {
  return {
    type: GRAPH_ADD_MESSAGE,
    message,
  };
};

export const GRAPH_ADD_CONNECTION = "GRAPH_ADD_CONNECTION";
export const addGraphConnection =
  (editGraph, connection, updateAudioServer) => async (dispatch) => {
    dispatch({
      type: GRAPH_ADD_CONNECTION,
      connection,
    });

    if (updateAudioServer) {
      await services.audio.AddConnection({
        graph: { id: editGraph.id },
        connection: serializer.generateConnectionProto(connection, editGraph),
      });
    }
  };

export const GRAPH_REMOVE_CONNECTION = "GRAPH_REMOVE_CONNECTION";
export const removeGraphConnection =
  (graph, connectionId, updateAudioServer) => async (dispatch) => {
    if (updateAudioServer) {
      const con = graph.connections.find((c) => c.id === connectionId);
      await services.audio.DeleteConnection({
        graph: { id: graph.id },
        connection: serializer.generateConnectionProto(con, graph),
      });
    }
    dispatch({
      type: GRAPH_REMOVE_CONNECTION,
      id: connectionId,
    });
  };

export const GRAPH_UPDATE_ID = "GRAPH_UPDATE_ID";
export const updateGraphId = (id) => {
  return {
    type: GRAPH_UPDATE_ID,
    id,
  };
};

const _updatePlugin = (plugin) => {
  return {
    type: PLUGINS_UPDATE_PLUGIN,
    plugin,
  };
};

export const PLUGINS_UPDATE_PLUGIN = "PLUGINS_UPDATE_PLUGIN";
export const updatePlugin =
  (name, position, updateAudioServer) => async (dispatch) => {
    let response = await services.ducks.DescribePlugin({ name });
    dispatch(_updatePlugin(response.plugin));
    // addPlugin(response.plugin, position);

    let node = serializer.generatePluginNode({
      id: uuid(),
      instance: response.plugin,
      position,
    });
    node.data.name = response.plugin.name;
    node.draggable = true;

    dispatch(addGraphNode(node));

    if (updateAudioServer) {
      await services.ducks.AddNode({
        graph: { id: this.props.graph.editGraph.id },
        node: serializer.generateNodeProto(node),
      });
    }
  };

export const DASHBOARD_SET_GRAPHS = "DASHBOARD_SET_GRAPHS";
export const setDashboardGraphs = (graphs) => {
  return {
    type: DASHBOARD_SET_GRAPHS,
    graphs,
  };
};

export const DASHBOARD_SET_CURRENTLY_RUNNING_GRAPH =
  "DASHBOARD_SET_CURRENTLY_RUNNING_GRAPH";
export const setCurrentlyRunningGraph = (id) => {
  return {
    type: DASHBOARD_SET_CURRENTLY_RUNNING_GRAPH,
    id,
  };
};

export const runGraph = (editGraph) => async (dispatch) => {
  let graph = serializer.toProto(editGraph);

  await services.audio.CreateGraph({ graph });
  await services.audio.EnableGraph({ graph: graph.id });

  dispatch(setCurrentlyRunningGraph(graph.id));
  dispatch(
    addGraphMessage({
      severity: "success",
      text: "Playing: " + graph.id,
    })
  );
};

export const GRAPH_SET_EDIT_GRAPH = "GRAPH_SET_EDIT_GRAPH";
export const setEditGraph = (graph) => {
  return {
    type: GRAPH_SET_EDIT_GRAPH,
    graph,
  };
};

// export const DASHBOARD_UPDATE_GRAPH = "DASHBOARD_UPDATE_GRAPH";
// export const updateGraph = (graph) => {
//   return {
//     type: DASHBOARD_UPDATE_GRAPH,
//     graph,
//   };
// };

export const SETTINGING_SET_EXE_PATH = "SETTINGING_SET_EXE_PATH";
export const setExePath = (exe) => {
  return {
    type: SETTINGING_SET_EXE_PATH,
    exe,
  };
};
export const SETTINGING_SET_CONFIG_PATH = "SETTINGING_SET_CONFIG_PATH";
export const setConfigPath = (configPath) => {
  return {
    type: SETTINGING_SET_CONFIG_PATH,
    configPath,
  };
};
export const SETTINGING_SET_ENDPOINT = "SETTINGING_SET_ENDPOINT";
export const setEndpoint = (endpoint) => {
  return {
    type: SETTINGING_SET_ENDPOINT,
    endpoint,
  };
};

export const AUTH_SET_USER = "AUTH_SET_USER";
export const setAuthUser = (user) => {
  return {
    type: AUTH_SET_USER,
    user,
  };
};

export const AUTH_SET_USER_TOKEN = "AUTH_SET_USER_TOKEN";
export const setAuthUserToken = (token) => {
  return {
    type: AUTH_SET_USER_TOKEN,
    token,
  };
};

export const AUTH_IS_UPDATING_TOKEN = "AUTH_IS_UPDATING_TOKEN";
export const setAuthIsUpdatingToken = (isUpdating) => {
  return {
    type: AUTH_IS_UPDATING_TOKEN,
    isUpdating,
  };
};

export const AUTH_LOG_USER_OUT = "AUTH_LOG_USER_OUT";
export const logoutUser = () => {
  return {
    type: AUTH_LOG_USER_OUT,
  };
};

export const AUTH_SET_CREDENTIALS = "AUTH_SET_CREDENTIALS";
export const setCredentials = (email, password) => {
  return {
    type: AUTH_SET_CREDENTIALS,
    email,
    password,
  };
};

export const GRAPH_SET_OWNED_GRAPH = "GRAPH_SET_OWNED_GRAPH";
export const setOwnedGraph = (graph) => {
  return {
    type: GRAPH_SET_OWNED_GRAPH,
    graph,
  };
};

export const createOwnedGraph = (editGraph) => async (dispatch) => {
  let graph = serializer.toProto(editGraph);

  await services.audio.CreateGraph({ graph });
  dispatch(
    addGraphMessage({
      severity: "success",
      text: "Graph probably saved.",
    })
  );
};

export const deleteOwnedGraph = (graph) => async (dispatch) => {
  await services.graph.deleteGraph({ "graph.uuid": graph.uuid });
};

export const updateOwnedGraph = (editGraph, ownedGraph) => async (dispatch) => {
  const graph = serializer.toProto(editGraph);
  // graph.uuid = graph.id;
  ownedGraph.graph = graph;
  let response = await services.graph.updateGraph(
    { "graph.uuid": ownedGraph.uuid },
    { graph }
  );
  dispatch(setOwnedGraph(response.body.graph));
};

export const newGraph = () => async (dispatch) => {
  let editGraph = {
    id: uuid(),
    nodes: getAudioNodes(),
    connections: [],
  };
  editGraph.nodes.map((n) => dispatch(addGraphNode(n)));
  dispatch(updateGraphId(editGraph.id));

  let graph = serializer.toProto(editGraph);
  // graph.name = "hello";

  let response = await services.graph.createGraph({ graph: { graph } });

  dispatch({
    type: GRAPH_SET_OWNED_GRAPH,
    graph: response.body.graph,
  });
};

export const GRAPH_SET_OWNED_GRAPH_NAME = "GRAPH_SET_OWNED_GRAPH_NAME";
export const setOwnedGraphName = (name) => {
  return {
    type: GRAPH_SET_OWNED_GRAPH_NAME,
    name,
  };
};

export const SEARCH_LIST_GRAPHS = "SEARCH_LIST_GRAPHS";
export const listSearchGraphs = (page) => async (dispatch) => {
  let response = await services.graph.listGraph({ filter: { page } });

  dispatch({
    type: SEARCH_LIST_GRAPHS,
    graphs: response.body.graphs,
  });
};

export const SEARCH_IS_LOADING = "SEARCH_IS_LOADING";
export const searchSetLoading = (isLoading) => (dispatch) => {
  dispatch({
    type: SEARCH_IS_LOADING,
    isLoading,
  });
};

export const SOUNDBOARD_ADD_SOUND = "SOUNDBOARD_ADD_SOUND";
export const addSoundboardSound = (sound) => {
  return {
    type: SOUNDBOARD_ADD_SOUND,
    sound,
  };
};

export const SOUNDBOARD_DELETE_SOUND = "SOUNDBOARD_DELETE_SOUND";
export const deleteSoundboardSound = (sound) => {
  return {
    type: SOUNDBOARD_DELETE_SOUND,
    sound,
  };
};

export const SOUNDBOARD_SET_KEYMAP = "SOUNDBOARD_SET_KEYMAP";
export const setKeyMap = (binding) => {
  services.keybinding.registerKeybinding(binding);
  return {
    type: SOUNDBOARD_SET_KEYMAP,
    binding,
  };
};

export const SOUNDBOARD_DELETE_KEYMAP = "SOUNDBOARD_DELETE_KEYMAP";
export const deleteKeyMap = (binding) => {
  services.keybinding.unregisterKeybinding(binding);
  return {
    type: SOUNDBOARD_DELETE_KEYMAP,
    binding,
  };
};
export const SOUNDBOARD_SET_PLAYBACK_DEVICE = "SOUNDBOARD_SET_PLAYBACK_DEVICE";
export const setPlaybackDevice = (playbackDevice) => {
  return {
    type: SOUNDBOARD_SET_PLAYBACK_DEVICE,
    playbackDevice,
  };
};

export const SOUNDBOARD_SET_PLAYBACK_DEVICES =
  "SOUNDBOARD_SET_PLAYBACK_DEVICES";
export const setPlaybackDevices = (devices) => {
  return {
    type: SOUNDBOARD_SET_PLAYBACK_DEVICES,
    devices,
  };
};

export const SOUNDBOARD_SET_VOLUME = "SOUNDBOARD_SET_VOLUME";
export const setSoundVolume = (sound, volume) => {
  return {
    type: SOUNDBOARD_SET_VOLUME,
    sound,
    volume,
  };
};
