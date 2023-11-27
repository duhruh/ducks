import { WINDOW_RESTORE, WINDOW_MAXIMIZE } from "../actions";

const defaultState = {
  isMaximized: false,
};
const window = (state = defaultState, action) => {
  switch (action.type) {
    case WINDOW_RESTORE:
      return {
        ...state,
        isMaximized: false,
      };
    case WINDOW_MAXIMIZE:
      return {
        ...state,
        isMaximized: true,
      };
    default:
      return state;
  }
};

export default window;
