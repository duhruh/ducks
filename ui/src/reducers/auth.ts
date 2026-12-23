import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { DEMO_USER } from "../data/demoData";
import type { ThunkExtra } from "../store/types";
import type { UserInfo } from "../types/models";

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterCredentials extends LoginCredentials {
  username: string;
}

export interface AuthState {
  email: string;
  token: string;
  user: UserInfo;
  isLoggedIn: boolean;
  isOffline: boolean;
  isDemo: boolean;
  isUpdating: boolean;
  error: string | null;
}

const initialState: AuthState = {
  email: "",
  token: "",
  user: {},
  isLoggedIn: false,
  isOffline: false,
  isDemo: false,
  isUpdating: false,
  error: null,
};

export const loginUser = createAsyncThunk<
  { token: string; email: string },
  LoginCredentials,
  { extra: ThunkExtra }
>("auth/loginUser", async (credentials, thunkAPI) => {
  const response = await thunkAPI.extra.services.auth.loginUser({
    user: {
      email: credentials.email,
      password: credentials.password,
    },
  });
  const token = response.accessToken.token;
  thunkAPI.extra.services.auth.setAccessToken(token);
  thunkAPI.extra.services.graph.setAccessToken(token);
  return { token, email: credentials.email };
});

export const registerUser = createAsyncThunk<
  { user: UserInfo; token: string; email: string },
  RegisterCredentials,
  { extra: ThunkExtra }
>("auth/registerUser", async (credentials, thunkAPI) => {
  const created = await thunkAPI.extra.services.auth.createUser({
    user: {
      email: credentials.email,
      username: credentials.username,
      password: credentials.password,
    },
  });
  const loginRes = await thunkAPI.extra.services.auth.loginUser({
    user: {
      email: credentials.email,
      password: credentials.password,
    },
  });
  const token = loginRes.accessToken.token;
  thunkAPI.extra.services.auth.setAccessToken(token);
  thunkAPI.extra.services.graph.setAccessToken(token);
  return { user: created.user, token, email: credentials.email };
});

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    setEmail: (state, action: PayloadAction<string>) => {
      state.email = action.payload;
    },
    setAuthUser: (state, action: PayloadAction<UserInfo>) => {
      state.user = action.payload;
    },
    setAuthUserToken: (state, action: PayloadAction<string>) => {
      state.token = action.payload;
      state.isLoggedIn = action.payload.length > 0;
      state.isOffline = false;
      state.isDemo = false;
      state.error = null;
    },
    continueOffline: (state) => {
      state.token = "";
      state.email = "";
      state.user = { username: "Local User" };
      state.isOffline = true;
      state.isDemo = false;
      state.isLoggedIn = true;
      state.isUpdating = false;
      state.error = null;
    },
    enterDemoMode: (state) => {
      state.token = "";
      state.email = DEMO_USER.email ?? "";
      state.user = { ...DEMO_USER };
      state.isOffline = true;
      state.isDemo = true;
      state.isLoggedIn = true;
      state.isUpdating = false;
      state.error = null;
    },
    logoutUser: (state) => {
      state.token = "";
      state.email = "";
      state.isLoggedIn = false;
      state.isOffline = false;
      state.isDemo = false;
      state.user = {};
      state.error = null;
    },
    setAuthIsUpdatingToken: (state, action: PayloadAction<boolean>) => {
      state.isUpdating = action.payload;
    },
    clearAuthError: (state) => {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loginUser.pending, (state) => {
        state.isUpdating = true;
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.isUpdating = false;
        state.email = action.payload.email;
        state.token = action.payload.token;
        state.isLoggedIn = true;
        state.isOffline = false;
        state.isDemo = false;
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.isUpdating = false;
        state.error = action.error.message ?? "Login failed";
      })
      .addCase(registerUser.pending, (state) => {
        state.isUpdating = true;
        state.error = null;
      })
      .addCase(registerUser.fulfilled, (state, action) => {
        state.isUpdating = false;
        state.email = action.payload.email;
        state.user = action.payload.user;
        state.token = action.payload.token;
        state.isLoggedIn = true;
        state.isOffline = false;
        state.isDemo = false;
      })
      .addCase(registerUser.rejected, (state, action) => {
        state.isUpdating = false;
        state.error = action.error.message ?? "Registration failed";
      });
  },
});

export const {
  setEmail,
  setAuthUser,
  setAuthUserToken,
  continueOffline,
  enterDemoMode,
  logoutUser,
  setAuthIsUpdatingToken,
  clearAuthError,
} = authSlice.actions;

export default authSlice.reducer;
