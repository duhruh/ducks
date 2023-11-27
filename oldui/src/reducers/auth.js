import {
  AUTH_IS_UPDATING_TOKEN,
  AUTH_LOG_USER_OUT,
  AUTH_SET_CREDENTIALS,
  AUTH_SET_USER,
  AUTH_SET_USER_TOKEN,
} from "../actions";

const defaultState = {
  email: "",
  password: "",
  token: "",
  user: {},
  isLoggedIn: false,
  isUpdating: false,
};
const ducks = (state = defaultState, action) => {
  switch (action.type) {
    case AUTH_SET_CREDENTIALS:
      return {
        ...state,
        email: action.email,
        password: action.password,
      };
    case AUTH_SET_USER:
      return {
        ...state,
        user: action.user,
      };
    case AUTH_SET_USER_TOKEN:
      return {
        ...state,
        token: action.token,
        isLoggedIn: true,
      };
    case AUTH_LOG_USER_OUT:
      return {
        ...state,
        token: "",
        isLoggedIn: false,
        user: {},
      };
    case AUTH_IS_UPDATING_TOKEN:
      return {
        ...state,
        isUpdating: action.isUpdating,
      };
    default:
      return state;
  }
};

export default ducks;
