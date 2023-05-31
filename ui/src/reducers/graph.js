import {
  GRAPH_ADD_CONNECTION,
  GRAPH_ADD_MESSAGE,
  GRAPH_ADD_NODE,
  GRAPH_DELETE_EDIT_GRAPH,
  GRAPH_DELETE_NODE,
  GRAPH_DELETE_OWNED_GRAPH,
  GRAPH_DISMISS_MESSAGE,
  GRAPH_REMOVE_CONNECTION,
  GRAPH_SET_EDIT_GRAPH,
  GRAPH_SET_NODE_LOCK,
  GRAPH_SET_OWNED_GRAPH,
  GRAPH_SET_OWNED_GRAPH_NAME,
  GRAPH_UPDATE_ID,
  GRAPH_UPDATE_NODE_POSITION,
} from "../actions";
import { deepCopy } from "../core/utils";

const defaultState = {
  messages: [],
  editGraph: {
    id: "",
    nodes: [],
    connections: [],
  },
  ownedGraph: {
    name: "",
    graph: {
      id: "",
      nodes: [],
      connections: [],
    },
  },
};

const emptyState = deepCopy(defaultState);

const graph = (state = defaultState, action) => {
  let { editGraph, messages } = state;

  switch (action.type) {
    case GRAPH_DELETE_OWNED_GRAPH:
      return {
        ...state,
        ownedGraph: deepCopy(emptyState.ownedGraph),
      };
    case GRAPH_DELETE_EDIT_GRAPH:
      return {
        ...state,
        editGraph: deepCopy(emptyState.editGraph),
      };
    case GRAPH_SET_OWNED_GRAPH_NAME:
      let { ownedGraph } = state;
      ownedGraph.name = action.name;
      return {
        ...state,
        ownedGraph,
      };
    case GRAPH_SET_OWNED_GRAPH:
      // console.log("in reducer: ", action.graph);
      return {
        ...state,
        ownedGraph: action.graph,
      };
    case GRAPH_SET_EDIT_GRAPH:
      return {
        ...state,
        editGraph: action.graph,
      };
    case GRAPH_UPDATE_ID:
      editGraph.id = action.id;
      return {
        ...state,
        editGraph,
      };
    case GRAPH_DELETE_NODE:
      editGraph.nodes = editGraph.nodes.filter(
        (node) => node.id !== action.node.id
      );
      return {
        ...state,
        editGraph,
      };
    case GRAPH_UPDATE_NODE_POSITION:
      editGraph.nodes.forEach((n) => {
        if (n.id === action.node.id) {
          n.position = action.position;
        }
      });
      return {
        ...state,
        editGraph,
      };
    case GRAPH_REMOVE_CONNECTION:
      const connections = editGraph.connections.filter(
        (c) => c.id !== action.id
      );
      editGraph.connections = connections;
      return {
        ...state,
        editGraph,
      };
    case GRAPH_ADD_CONNECTION:
      if (
        editGraph.connections.some(
          (connection) => connection.id === action.connection.id
        )
      ) {
        return {
          ...state,
        };
      }
      editGraph.connections = editGraph.connections.concat(action.connection);
      return {
        ...state,
        editGraph,
      };
    case GRAPH_ADD_MESSAGE:
      if (messages.some((m) => m.text === action.message.text)) {
        return {
          ...state,
        };
      }
      return {
        ...state,
        messages: messages.concat(action.message),
      };
    case GRAPH_DISMISS_MESSAGE:
      const leftover = messages.filter((m) => m.text !== action.message.text);
      return {
        ...state,
        messages: leftover,
      };
    case GRAPH_SET_NODE_LOCK:
      editGraph.nodes.forEach((node) => {
        if (node.id !== action.nodeId) {
          return;
        }
        node.draggable = action.locked;
      });

      return {
        ...state,
        editGraph,
      };
    case GRAPH_ADD_NODE:
      editGraph.nodes.push(action.node);
      return {
        ...state,
        editGraph,
      };
    default:
      return state;
  }
};

export default graph;
