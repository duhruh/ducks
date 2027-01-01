import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { isFirebaseAuthEnabled } from "../config/firebase";
import { DEMO_USER } from "../data/demoData";
import FirebaseAuthService, {
  MfaRequiredError,
  type FirebaseSessionResult,
  type MfaHintSummary,
} from "../services/FirebaseAuthService";
import type { ThunkExtra } from "../store/types";
import type { UserInfo } from "../types/models";

const firebaseAuthService = new FirebaseAuthService();

async function syncBackendUserProfile(
  authService: ThunkExtra["services"]["auth"],
  profile: {
    uuid?: string;
    email: string;
    username: string;
    photoUrl: string;
  },
  explicitClearPhoto = false
): Promise<UserInfo | null> {
  try {
    if (profile.uuid && explicitClearPhoto) {
      const updated = await authService.updateUser(profile.uuid, {
        user: {
          uuid: profile.uuid,
          email: profile.email,
          username: profile.username,
          photoUrl: profile.photoUrl,
        },
      });
      return updated?.user ?? null;
    }
    const synced = await authService.createUser({
      user: {
        email: profile.email,
        username: profile.username,
        photoUrl: profile.photoUrl,
      },
    });
    if (explicitClearPhoto && synced?.user?.uuid) {
      const updated = await authService.updateUser(synced.user.uuid, {
        user: {
          uuid: synced.user.uuid,
          email: profile.email,
          username: profile.username,
          photoUrl: "",
        },
      });
      return updated?.user ?? synced.user;
    }
    return synced?.user ?? null;
  } catch {
    return null;
  }
}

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
  emailVerified?: boolean;
  authProvider?: "local" | "firebase";
  mfaRequired?: boolean;
  mfaHints?: MfaHintSummary[];
  passwordResetSent?: boolean;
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
  emailVerified: false,
  authProvider: "local",
  mfaRequired: false,
  mfaHints: [],
  passwordResetSent: false,
};

export interface LoginResult {
  token: string;
  email: string;
  user?: UserInfo;
  emailVerified?: boolean;
  authProvider: "local" | "firebase";
}

export interface LoginRejectValue {
  message: string;
  mfaRequired?: boolean;
  mfaHints?: MfaHintSummary[];
}

export const loginUser = createAsyncThunk<
  LoginResult,
  LoginCredentials,
  { extra: ThunkExtra; rejectValue: LoginRejectValue }
>("auth/loginUser", async (credentials, thunkAPI) => {
  if (isFirebaseAuthEnabled()) {
    try {
      const session = await firebaseAuthService.signIn(
        credentials.email,
        credentials.password
      );
      thunkAPI.extra.services.auth.setAccessToken(session.token);
      thunkAPI.extra.services.graph.setAccessToken(session.token);
      const syncedUser = await syncBackendUserProfile(
        thunkAPI.extra.services.auth,
        {
          email: session.email,
          username: session.username,
          photoUrl: session.photoURL,
        }
      );
      return {
        token: session.token,
        email: session.email,
        user: {
          uuid: syncedUser?.uuid,
          username: session.username,
          email: session.email,
          photoURL: session.photoURL,
          role: syncedUser?.role ?? "user",
        },
        emailVerified: session.emailVerified,
        authProvider: "firebase",
      };
    } catch (err) {
      if (err instanceof MfaRequiredError) {
        return thunkAPI.rejectWithValue({
          message: err.message,
          mfaRequired: true,
          mfaHints: err.hints,
        });
      }
      return thunkAPI.rejectWithValue({
        message: err instanceof Error ? err.message : "Login failed",
      });
    }
  }

  const response = await thunkAPI.extra.services.auth.loginUser({
    user: {
      email: credentials.email,
      password: credentials.password,
    },
  });
  const token = response.accessToken.token;
  thunkAPI.extra.services.auth.setAccessToken(token);
  thunkAPI.extra.services.graph.setAccessToken(token);
  return { token, email: credentials.email, authProvider: "local" };
});

export const completeMfaLogin = createAsyncThunk<
  LoginResult,
  { code: string; hintUid?: string },
  { extra: ThunkExtra }
>("auth/completeMfaLogin", async ({ code, hintUid }, thunkAPI) => {
  const session = await firebaseAuthService.resolveTotpSignIn(code, hintUid);
  thunkAPI.extra.services.auth.setAccessToken(session.token);
  thunkAPI.extra.services.graph.setAccessToken(session.token);
  const syncedUser = await syncBackendUserProfile(
    thunkAPI.extra.services.auth,
    {
      email: session.email,
      username: session.username,
      photoUrl: session.photoURL,
    }
  );
  return {
    token: session.token,
    email: session.email,
    user: {
      uuid: syncedUser?.uuid,
      username: session.username,
      email: session.email,
      photoURL: session.photoURL,
      role: syncedUser?.role ?? "user",
    },
    emailVerified: session.emailVerified,
    authProvider: "firebase",
  };
});

export const registerUser = createAsyncThunk<
  {
    user: UserInfo;
    token: string;
    email: string;
    emailVerified?: boolean;
    authProvider: "local" | "firebase";
  },
  RegisterCredentials,
  { extra: ThunkExtra }
>("auth/registerUser", async (credentials, thunkAPI) => {
  if (isFirebaseAuthEnabled()) {
    const session = await firebaseAuthService.signUp(
      credentials.email,
      credentials.username,
      credentials.password,
      (idToken) => {
        thunkAPI.extra.services.auth.setAccessToken(idToken);
        return thunkAPI.extra.services.auth.sendVerificationEmail();
      }
    );
    thunkAPI.extra.services.auth.setAccessToken(session.token);
    thunkAPI.extra.services.graph.setAccessToken(session.token);
    let userProfile: UserInfo = {
      username: session.username,
      email: session.email,
      photoURL: session.photoURL,
      role: "user",
    };
    const synced = await syncBackendUserProfile(thunkAPI.extra.services.auth, {
      email: session.email,
      username: session.username,
      photoUrl: session.photoURL,
    });
    if (synced) {
      userProfile = {
        ...synced,
        photoURL: synced.photoURL ?? session.photoURL,
      };
    }
    return {
      user: userProfile,
      token: session.token,
      email: session.email,
      emailVerified: session.emailVerified,
      authProvider: "firebase",
    };
  }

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
  return {
    user: created.user,
    token,
    email: credentials.email,
    authProvider: "local",
  };
});

export const sendPasswordReset = createAsyncThunk<
  void,
  string,
  { extra: ThunkExtra }
>("auth/sendPasswordReset", async (email, thunkAPI) => {
  await firebaseAuthService.sendPasswordReset(email, (targetEmail) =>
    thunkAPI.extra.services.auth.sendPasswordResetEmail(targetEmail)
  );
});

export const updateUserPhoto = createAsyncThunk<
  FirebaseSessionResult,
  string,
  { extra: ThunkExtra; state: { auth: AuthState } }
>("auth/updateUserPhoto", async (photoURL, thunkAPI) => {
  const session = await firebaseAuthService.updateUserPhoto(photoURL);
  thunkAPI.extra.services.auth.setAccessToken(session.token);
  thunkAPI.extra.services.graph.setAccessToken(session.token);
  const existingUuid = thunkAPI.getState()?.auth?.user?.uuid;
  await syncBackendUserProfile(
    thunkAPI.extra.services.auth,
    {
      uuid: existingUuid,
      email: session.email,
      username: session.username,
      photoUrl: session.photoURL,
    },
    session.photoURL === ""
  );
  return session;
});

export const updateDisplayName = createAsyncThunk<
  FirebaseSessionResult,
  string,
  { extra: ThunkExtra; state: { auth: AuthState } }
>("auth/updateDisplayName", async (username, thunkAPI) => {
  const session = await firebaseAuthService.updateDisplayName(username);
  thunkAPI.extra.services.auth.setAccessToken(session.token);
  thunkAPI.extra.services.graph.setAccessToken(session.token);
  const existingUuid = thunkAPI.getState()?.auth?.user?.uuid;
  await syncBackendUserProfile(thunkAPI.extra.services.auth, {
    uuid: existingUuid,
    email: session.email,
    username: session.username,
    photoUrl: session.photoURL,
  });
  return session;
});

export const changeUserPassword = createAsyncThunk<
  void,
  { currentPassword: string; newPassword: string },
  { extra: ThunkExtra }
>("auth/changeUserPassword", async ({ currentPassword, newPassword }) => {
  await firebaseAuthService.changePassword(currentPassword, newPassword);
});

export const deleteCurrentAccount = createAsyncThunk<
  void,
  string,
  { extra: ThunkExtra }
>("auth/deleteCurrentAccount", async (currentPassword, thunkAPI) => {
  await firebaseAuthService.deleteAccount(currentPassword, async () => {
    try {
      await thunkAPI.extra.services.auth.deleteUser();
    } catch {
      // Backend profile may not exist yet or be temporarily unreachable.
    }
  });
  thunkAPI.extra.services.auth.setAccessToken("");
  thunkAPI.extra.services.graph.setAccessToken("");
  thunkAPI.dispatch(logoutUser());
});

export const signOutUser = createAsyncThunk<void, void, { extra: ThunkExtra }>(
  "auth/signOutUser",
  async (_, thunkAPI) => {
    if (isFirebaseAuthEnabled()) {
      await firebaseAuthService.signOut();
    }
    thunkAPI.extra.services.auth.setAccessToken("");
    thunkAPI.extra.services.graph.setAccessToken("");
    thunkAPI.dispatch(logoutUser());
  }
);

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
    syncAuthUserProfile: (
      state,
      action: PayloadAction<{
        uuid?: string;
        email?: string;
        username?: string;
        photoURL?: string;
      }>
    ) => {
      if (action.payload.uuid) {
        state.user.uuid = action.payload.uuid;
      }
      if (action.payload.email) {
        state.email = action.payload.email;
        state.user.email = action.payload.email;
      }
      if (action.payload.username !== undefined) {
        state.user.username = action.payload.username;
      }
      if (action.payload.photoURL !== undefined) {
        state.user.photoURL = action.payload.photoURL;
      }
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
      state.emailVerified = false;
      state.authProvider = "local";
      state.mfaRequired = false;
      state.mfaHints = [];
      state.passwordResetSent = false;
    },
    setAuthIsUpdatingToken: (state, action: PayloadAction<boolean>) => {
      state.isUpdating = action.payload;
    },
    setEmailVerified: (state, action: PayloadAction<boolean>) => {
      state.emailVerified = action.payload;
    },
    clearAuthError: (state) => {
      state.error = null;
      state.passwordResetSent = false;
    },
    clearMfaChallenge: (state) => {
      state.mfaRequired = false;
      state.mfaHints = [];
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loginUser.pending, (state) => {
        state.isUpdating = true;
        state.error = null;
        state.passwordResetSent = false;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.isUpdating = false;
        state.email = action.payload.email;
        state.token = action.payload.token;
        if (action.payload.user) {
          state.user = action.payload.user;
        }
        state.emailVerified = action.payload.emailVerified ?? state.emailVerified;
        state.authProvider = action.payload.authProvider;
        state.isLoggedIn = true;
        state.isOffline = false;
        state.isDemo = false;
        state.mfaRequired = false;
        state.mfaHints = [];
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.isUpdating = false;
        if (action.payload?.mfaRequired) {
          state.mfaRequired = true;
          state.mfaHints = action.payload.mfaHints ?? [];
          state.error = null;
          return;
        }
        state.error =
          action.payload?.message ?? action.error.message ?? "Login failed";
      })
      .addCase(completeMfaLogin.pending, (state) => {
        state.isUpdating = true;
        state.error = null;
      })
      .addCase(completeMfaLogin.fulfilled, (state, action) => {
        state.isUpdating = false;
        state.email = action.payload.email;
        state.token = action.payload.token;
        if (action.payload.user) {
          state.user = action.payload.user;
        }
        state.emailVerified = action.payload.emailVerified ?? state.emailVerified;
        state.authProvider = action.payload.authProvider;
        state.isLoggedIn = true;
        state.isOffline = false;
        state.isDemo = false;
        state.mfaRequired = false;
        state.mfaHints = [];
      })
      .addCase(completeMfaLogin.rejected, (state, action) => {
        state.isUpdating = false;
        state.error =
          action.error.message ?? "Invalid two-factor verification code";
      })
      .addCase(registerUser.pending, (state) => {
        state.isUpdating = true;
        state.error = null;
        state.passwordResetSent = false;
      })
      .addCase(registerUser.fulfilled, (state, action) => {
        state.isUpdating = false;
        state.email = action.payload.email;
        state.user = action.payload.user;
        state.token = action.payload.token;
        state.emailVerified = action.payload.emailVerified ?? false;
        state.authProvider = action.payload.authProvider;
        state.isLoggedIn = true;
        state.isOffline = false;
        state.isDemo = false;
        state.mfaRequired = false;
        state.mfaHints = [];
      })
      .addCase(registerUser.rejected, (state, action) => {
        state.isUpdating = false;
        state.error = action.error.message ?? "Registration failed";
      })
      .addCase(sendPasswordReset.pending, (state) => {
        state.isUpdating = true;
        state.error = null;
        state.passwordResetSent = false;
      })
      .addCase(sendPasswordReset.fulfilled, (state) => {
        state.isUpdating = false;
        state.passwordResetSent = true;
      })
      .addCase(sendPasswordReset.rejected, (state, action) => {
        state.isUpdating = false;
        state.passwordResetSent = false;
        state.error = action.error.message ?? "Could not send password reset email";
      })
      .addCase(updateUserPhoto.fulfilled, (state, action) => {
        state.token = action.payload.token;
        state.user = {
          ...state.user,
          username: action.payload.username,
          email: action.payload.email,
          photoURL: action.payload.photoURL,
        };
      })
      .addCase(updateDisplayName.fulfilled, (state, action) => {
        state.token = action.payload.token;
        state.user = {
          ...state.user,
          username: action.payload.username,
          email: action.payload.email,
          photoURL: action.payload.photoURL,
        };
      });
  },
});

export const {
  setEmail,
  setAuthUser,
  syncAuthUserProfile,
  setAuthUserToken,
  continueOffline,
  enterDemoMode,
  logoutUser,
  setAuthIsUpdatingToken,
  setEmailVerified,
  clearAuthError,
  clearMfaChallenge,
} = authSlice.actions;

export default authSlice.reducer;
