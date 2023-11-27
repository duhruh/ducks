import { SEARCH_LIST_GRAPHS } from "../actions";

const defaultState = {
  graphs: [],
  isLoading: true,
};
const search = (state = defaultState, action) => {
  switch (action.type) {
    case SEARCH_LIST_GRAPHS:
      return {
        ...state,
        graphs: action.graphs,
        isLoading: false,
      };
    default:
      return state;
  }
};

export default search;
