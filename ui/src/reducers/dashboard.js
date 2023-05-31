import {
  DASHBOARD_SET_CURRENTLY_RUNNING_GRAPH,
  DASHBOARD_SET_GRAPHS,
} from "../actions";

const defaultState = {
  currentlyRunning: "",
  graphs: [{ id: "1", nodes: [], connections: [] }],
};
const dashboard = (state = defaultState, action) => {
  switch (action.type) {
    case DASHBOARD_SET_CURRENTLY_RUNNING_GRAPH:
      return {
        ...state,
        currentlyRunning: action.id,
      };
    case DASHBOARD_SET_GRAPHS:
      return {
        ...state,
        graphs: action.graphs,
      };
    // case DASHBOARD_UPDATE_GRAPH:
    //   let graphs = state.graphs;
    //   const index = graphs.findIndex((graph) => graph.id === action.graph.id);
    //   graphs[index] = action.graph;
    //   return {
    //     ...state,
    //     graphs,
    //   };
    default:
      return state;
  }
};

export default dashboard;
