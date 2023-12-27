import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";

export const refreshAuthToken = createAsyncThunk(
  "auth/refreshAuthTokenStatus",
  async (auth: Credentials, thunkAPI) => {
    thunkAPI.dispatch(setAuthIsUpdatingToken(true));
    const { body } = await thunkAPI.extra.services.auth.loginUser({
      user: {
        email: auth.email,
        password: auth.password,
      },
    });
    return body;
  }
);

interface Credentials {
  email: string;
  password: string;
}

interface AuthState extends Credentials {
  token: string;
  user: any;
  isLoggedIn: boolean;
  isUpdating: boolean;
}

const defaultState: AuthState = {
  email: "",
  password: "",
  token: "",
  user: {},
  isLoggedIn: true,
  isUpdating: false,
};
//https://redux.js.org/usage/usage-with-typescript#define-slice-state-and-action-types
const authSlice = createSlice({
  name: "auth",
  initialState: defaultState,
  reducers: {
    setCredentials: (state, action) => {
      state.email = action.payload.email;
      state.password = action.payload.password;
    },
    setAuthUser: (state, action) => {
      state.user = action.payload.user;
    },
    setAuthUserToken: (state, action) => {
      state.token = action.payload.token;
      state.isLoggedIn = true;
    },
    logoutUser: (state) => {
      state.token = "";
      state.isLoggedIn = false;
      state.user = {};
    },
    setAuthIsUpdatingToken: (state, action) => {
      state.isUpdating = action.payload.isUpdatdaing;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(refreshAuthToken.fulfilled, (state, action) => {
      state.isUpdating = false;
      state.token = action.payload.accessToken.token;
    });
  },
});

export const {
  setCredentials,
  setAuthUser,
  setAuthUserToken,
  logoutUser,
  setAuthIsUpdatingToken,
} = authSlice.actions;


export default authSlice.reducer;
