import { ThemeProvider } from "@mui/material/styles";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AVATAR_PRESETS } from "../data/avatarPresets";
import rootReducer from "../reducers";
import configureServices from "../services/configureServices";
import configureTheme from "../theme";

const mockUser = vi.hoisted(() => ({
  current: {
    uid: "fb-1",
    email: "dj@ducks.audio",
    displayName: "DJ Quack",
    emailVerified: true,
    photoURL: "",
    getIdToken: vi.fn().mockResolvedValue("refreshed-id-token"),
  },
}));

const firebaseAuthMocks = vi.hoisted(() => ({
  updateProfile: vi.fn(),
  updatePassword: vi.fn(),
  reauthenticateWithCredential: vi.fn(),
  deleteUser: vi.fn(),
  emailAuthCredential: vi.fn(() => ({ providerId: "password" })),
  multiFactor: vi.fn(() => ({ enrolledFactors: [] })),
}));

vi.mock("../config/firebase", () => ({
  isFirebaseAuthEnabled: () => true,
  getFirebaseAuth: () => ({ currentUser: mockUser.current }),
}));

vi.mock("firebase/auth", () => ({
  EmailAuthProvider: {
    credential: firebaseAuthMocks.emailAuthCredential,
  },
  TotpMultiFactorGenerator: {
    FACTOR_ID: "totp",
    assertionForSignIn: vi.fn(),
    assertionForEnrollment: vi.fn(),
    generateSecret: vi.fn(),
  },
  createUserWithEmailAndPassword: vi.fn(),
  deleteUser: firebaseAuthMocks.deleteUser,
  getMultiFactorResolver: vi.fn(),
  multiFactor: firebaseAuthMocks.multiFactor,
  onIdTokenChanged: vi.fn(() => () => {}),
  reauthenticateWithCredential: firebaseAuthMocks.reauthenticateWithCredential,
  sendEmailVerification: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
  updatePassword: firebaseAuthMocks.updatePassword,
  updateProfile: firebaseAuthMocks.updateProfile,
}));

import Account from "./Account";

function renderAccount(photoURL = "") {
  mockUser.current.photoURL = photoURL;
  const customServices = configureServices({
    auth: { endpoint: "http://localhost:8080", token: "initial-token" },
    graph: { endpoint: "http://localhost:8080", token: "initial-token" },
    keybindings: {},
  });
  const store = configureStore({
    reducer: rootReducer,
    middleware: (g) =>
      g({
        serializableCheck: false,
        thunk: { extraArgument: { services: customServices } },
      }),
    preloadedState: {
      auth: {
        email: "dj@ducks.audio",
        token: "",
        user: {
          username: "DJ Quack",
          email: "dj@ducks.audio",
          role: "user",
          photoURL,
        },
        isLoggedIn: true,
        isOffline: false,
        isDemo: false,
        isUpdating: false,
        error: null,
        emailVerified: true,
        authProvider: "firebase",
        mfaRequired: false,
        mfaHints: [],
        passwordResetSent: false,
      },
    } as never,
  });

  render(
    <Provider store={store}>
      <ThemeProvider theme={configureTheme()}>
        <Account />
      </ThemeProvider>
    </Provider>
  );

  return { store, services: customServices };
}

describe("Account profile pictures", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser.current.photoURL = "";
    firebaseAuthMocks.updateProfile.mockImplementation(
      async (user: { photoURL: string }, patch: { photoURL?: string }) => {
        user.photoURL = patch.photoURL ?? "";
      }
    );
  });

  it("displays initials by default and lets user select and save a studio preset", async () => {
    const { store } = renderAccount("");
    expect(screen.getByTestId("account-user-avatar")).toHaveTextContent("DQ");

    fireEvent.click(screen.getByTestId("account-change-avatar-button"));
    expect(await screen.findByTestId("avatar-picker-dialog")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("avatar-preset-neon-duck"));
    expect(screen.getByTestId("avatar-picker-preview")).toHaveAttribute(
      "data-avatar-preset",
      "neon-duck"
    );

    const neonPreset = AVATAR_PRESETS.find((p) => p.id === "neon-duck")!;
    fireEvent.click(screen.getByTestId("avatar-save-button"));

    await waitFor(() => {
      expect(firebaseAuthMocks.updateProfile).toHaveBeenCalledWith(
        mockUser.current,
        { photoURL: neonPreset.url }
      );
      expect(store.getState().auth.user.photoURL).toBe(neonPreset.url);
      expect(store.getState().auth.token).toBe("refreshed-id-token");
    });

    expect(await screen.findByText("Profile picture updated.")).toBeInTheDocument();
    expect(screen.getByTestId("account-user-avatar")).toHaveAttribute(
      "data-avatar-preset",
      "neon-duck"
    );
  });

  it("shows validation error and disables save for non-HTTPS custom URLs", async () => {
    renderAccount("");
    fireEvent.click(screen.getByTestId("account-avatar-button"));
    expect(await screen.findByTestId("avatar-picker-dialog")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("avatar-custom-url-input"), {
      target: { value: "http://insecure.example.com/pic.png" },
    });

    expect(
      await screen.findByText("Avatar URL must be a valid https:// image link.")
    ).toBeInTheDocument();
    expect(screen.getByTestId("avatar-apply-url-button")).toBeDisabled();
    expect(screen.getByTestId("avatar-save-button")).toBeDisabled();
  });

  it("edits and saves display name", async () => {
    mockUser.current.displayName = "DJ Quack";
    firebaseAuthMocks.updateProfile.mockImplementation(
      async (user: { displayName: string }, patch: { displayName?: string }) => {
        user.displayName = patch.displayName ?? "";
      }
    );
    const { store } = renderAccount("");
    const input = screen.getByTestId("account-username-input");
    fireEvent.change(input, { target: { value: "Studio Duck" } });
    fireEvent.click(screen.getByTestId("account-save-username-button"));

    await waitFor(() => {
      expect(firebaseAuthMocks.updateProfile).toHaveBeenCalledWith(
        mockUser.current,
        { displayName: "Studio Duck" }
      );
      expect(store.getState().auth.user.username).toBe("Studio Duck");
    });
    expect(await screen.findByText("Display name updated.")).toBeInTheDocument();
  });

  it("validates password change mismatch and updates password on match", async () => {
    firebaseAuthMocks.reauthenticateWithCredential.mockResolvedValue(undefined);
    firebaseAuthMocks.updatePassword.mockResolvedValue(undefined);
    renderAccount("");

    fireEvent.change(screen.getByTestId("account-current-password"), {
      target: { value: "OldPass123!" },
    });
    fireEvent.change(screen.getByTestId("account-new-password"), {
      target: { value: "NewPass123!" },
    });
    fireEvent.change(screen.getByTestId("account-confirm-new-password"), {
      target: { value: "Mismatch123!" },
    });
    fireEvent.click(screen.getByTestId("account-change-password-button"));
    expect(
      await screen.findByText("New passwords do not match.")
    ).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("account-confirm-new-password"), {
      target: { value: "NewPass123!" },
    });
    fireEvent.click(screen.getByTestId("account-change-password-button"));
    await waitFor(() => {
      expect(firebaseAuthMocks.updatePassword).toHaveBeenCalledWith(
        mockUser.current,
        "NewPass123!"
      );
    });
    expect(
      await screen.findByText("Password updated successfully.")
    ).toBeInTheDocument();
  });

  it("requires DELETE confirmation and password before deleting account", async () => {
    firebaseAuthMocks.reauthenticateWithCredential.mockResolvedValue(undefined);
    firebaseAuthMocks.deleteUser.mockResolvedValue(undefined);
    const { store } = renderAccount("");

    fireEvent.click(screen.getByTestId("account-delete-button"));
    expect(await screen.findByTestId("account-delete-dialog")).toBeInTheDocument();
    expect(screen.getByTestId("account-delete-confirm-button")).toBeDisabled();

    fireEvent.change(screen.getByTestId("account-delete-confirm-input"), {
      target: { value: "DELETE" },
    });
    fireEvent.change(screen.getByTestId("account-delete-password-input"), {
      target: { value: "SecretPass!" },
    });
    expect(screen.getByTestId("account-delete-confirm-button")).toBeEnabled();

    fireEvent.click(screen.getByTestId("account-delete-confirm-button"));
    await waitFor(() => {
      expect(firebaseAuthMocks.deleteUser).toHaveBeenCalledWith(mockUser.current);
      expect(store.getState().auth.isLoggedIn).toBe(false);
    });
  });

  it("pushes and pulls cloud workspace preferences", async () => {
    const { services } = renderAccount("");
    services.auth.saveUserPreferences = vi
      .fn()
      .mockResolvedValue({ status: "ok", updatedAt: "2027-01-01T00:00:00Z" });
    services.auth.getUserPreferences = vi.fn().mockResolvedValue({
      preferences: {
        mixer: { enabled: true },
        settings: { autoStartEngine: false },
      },
      updatedAt: "2027-01-01T00:01:00Z",
    });

    fireEvent.click(screen.getByTestId("account-push-prefs-button"));
    expect(
      await screen.findByText("Workspace layout, mixer, and bindings pushed to cloud.")
    ).toBeInTheDocument();
    expect(services.auth.saveUserPreferences).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("account-pull-prefs-button"));
    expect(
      await screen.findByText("Workspace layout restored from cloud.")
    ).toBeInTheDocument();
    expect(services.auth.getUserPreferences).toHaveBeenCalledTimes(1);
  });
});
