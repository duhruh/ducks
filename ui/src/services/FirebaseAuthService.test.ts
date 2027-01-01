import { beforeEach, describe, expect, it, vi } from "vitest";

const firebaseAuthMocks = vi.hoisted(() => ({
  createUserWithEmailAndPassword: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  sendEmailVerification: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  updateProfile: vi.fn(),
  updatePassword: vi.fn(),
  reauthenticateWithCredential: vi.fn(),
  deleteUser: vi.fn(),
  emailAuthCredential: vi.fn(),
  signOut: vi.fn(),
  getMultiFactorResolver: vi.fn(),
  multiFactor: vi.fn(),
  onIdTokenChanged: vi.fn(),
  assertionForSignIn: vi.fn(),
  assertionForEnrollment: vi.fn(),
  generateSecret: vi.fn(),
}));

vi.mock("firebase/auth", () => ({
  EmailAuthProvider: {
    credential: firebaseAuthMocks.emailAuthCredential,
  },
  TotpMultiFactorGenerator: {
    FACTOR_ID: "totp",
    assertionForSignIn: firebaseAuthMocks.assertionForSignIn,
    assertionForEnrollment: firebaseAuthMocks.assertionForEnrollment,
    generateSecret: firebaseAuthMocks.generateSecret,
  },
  createUserWithEmailAndPassword:
    firebaseAuthMocks.createUserWithEmailAndPassword,
  deleteUser: firebaseAuthMocks.deleteUser,
  getMultiFactorResolver: firebaseAuthMocks.getMultiFactorResolver,
  multiFactor: firebaseAuthMocks.multiFactor,
  onIdTokenChanged: firebaseAuthMocks.onIdTokenChanged,
  reauthenticateWithCredential: firebaseAuthMocks.reauthenticateWithCredential,
  sendEmailVerification: firebaseAuthMocks.sendEmailVerification,
  sendPasswordResetEmail: firebaseAuthMocks.sendPasswordResetEmail,
  signInWithEmailAndPassword: firebaseAuthMocks.signInWithEmailAndPassword,
  signOut: firebaseAuthMocks.signOut,
  updatePassword: firebaseAuthMocks.updatePassword,
  updateProfile: firebaseAuthMocks.updateProfile,
}));

import { AuthApiError } from "./AuthService";
import FirebaseAuthService, {
  MfaRequiredError,
  clearPendingMfaResolver,
} from "./FirebaseAuthService";

describe("FirebaseAuthService", () => {
  const fakeAuth = { currentUser: null } as never;

  beforeEach(() => {
    vi.clearAllMocks();
    clearPendingMfaResolver();
  });

  it("signs up user, updates profile, sends verification email, and returns session", async () => {
    const fakeUser = {
      uid: "fb-1",
      email: "quack@ducks.audio",
      displayName: "DJ Quack",
      emailVerified: false,
      getIdToken: vi.fn().mockResolvedValue("id-tok-123"),
    };
    firebaseAuthMocks.createUserWithEmailAndPassword.mockResolvedValue({
      user: fakeUser,
    });
    firebaseAuthMocks.updateProfile.mockResolvedValue(undefined);
    firebaseAuthMocks.sendEmailVerification.mockResolvedValue(undefined);

    const svc = new FirebaseAuthService(fakeAuth);
    const session = await svc.signUp(
      "quack@ducks.audio",
      "DJ Quack",
      "StrongPass!"
    );

    expect(firebaseAuthMocks.createUserWithEmailAndPassword).toHaveBeenCalledWith(
      fakeAuth,
      "quack@ducks.audio",
      "StrongPass!"
    );
    expect(firebaseAuthMocks.updateProfile).toHaveBeenCalledWith(fakeUser, {
      displayName: "DJ Quack",
    });
    expect(firebaseAuthMocks.sendEmailVerification).toHaveBeenCalledWith(fakeUser);
    expect(session).toEqual({
      token: "id-tok-123",
      email: "quack@ducks.audio",
      username: "DJ Quack",
      emailVerified: false,
      uid: "fb-1",
      photoURL: "",
    });
  });

  it("throws MfaRequiredError and resolves TOTP sign-in", async () => {
    firebaseAuthMocks.signInWithEmailAndPassword.mockRejectedValue({
      code: "auth/multi-factor-auth-required",
    });
    const fakeResolver = {
      hints: [
        { uid: "hint-1", displayName: "Phone Auth", factorId: "totp" },
      ],
      resolveSignIn: vi.fn().mockResolvedValue({
        user: {
          uid: "fb-mfa",
          email: "mfa@ducks.audio",
          displayName: "MFA User",
          emailVerified: true,
          getIdToken: vi.fn().mockResolvedValue("mfa-id-tok"),
        },
      }),
    };
    firebaseAuthMocks.getMultiFactorResolver.mockReturnValue(fakeResolver);
    firebaseAuthMocks.assertionForSignIn.mockReturnValue({ type: "totp-assert" });

    const svc = new FirebaseAuthService(fakeAuth);
    await expect(svc.signIn("mfa@ducks.audio", "pass")).rejects.toBeInstanceOf(
      MfaRequiredError
    );

    const result = await svc.resolveTotpSignIn("123456");
    expect(firebaseAuthMocks.assertionForSignIn).toHaveBeenCalledWith(
      "hint-1",
      "123456"
    );
    expect(result.token).toBe("mfa-id-tok");
    expect(result.emailVerified).toBe(true);
  });

  it("sends password reset email", async () => {
    firebaseAuthMocks.sendPasswordResetEmail.mockResolvedValue(undefined);
    const svc = new FirebaseAuthService(fakeAuth);
    await svc.sendPasswordReset("  reset@ducks.audio ");
    expect(firebaseAuthMocks.sendPasswordResetEmail).toHaveBeenCalledWith(
      fakeAuth,
      "reset@ducks.audio"
    );
  });

  it("prefers backend verification sender with refreshed token and falls back on 503/404", async () => {
    const fakeUser = {
      uid: "fb-2",
      email: "quack2@ducks.audio",
      displayName: "DJ Quack",
      emailVerified: false,
      getIdToken: vi.fn().mockResolvedValue("fresh-id-tok"),
    };
    firebaseAuthMocks.createUserWithEmailAndPassword.mockResolvedValue({
      user: fakeUser,
    });
    firebaseAuthMocks.updateProfile.mockResolvedValue(undefined);
    firebaseAuthMocks.sendEmailVerification.mockResolvedValue(undefined);

    const svc = new FirebaseAuthService(fakeAuth);
    const backendSender = vi.fn().mockResolvedValue(undefined);
    await svc.signUp("quack2@ducks.audio", "DJ Quack", "StrongPass!", backendSender);

    expect(fakeUser.getIdToken).toHaveBeenCalledWith(true);
    expect(backendSender).toHaveBeenCalledWith("fresh-id-tok");
    expect(firebaseAuthMocks.sendEmailVerification).not.toHaveBeenCalled();

    const unavailableSender = vi
      .fn()
      .mockRejectedValue(new AuthApiError(503, "email service not configured"));
    await svc.signUp(
      "quack2@ducks.audio",
      "DJ Quack",
      "StrongPass!",
      unavailableSender
    );
    expect(firebaseAuthMocks.sendEmailVerification).toHaveBeenCalledWith(fakeUser);

    const notFoundSender = vi
      .fn()
      .mockRejectedValue(new AuthApiError(404, "not found"));
    await svc.signUp(
      "quack2@ducks.audio",
      "DJ Quack",
      "StrongPass!",
      notFoundSender
    );
    expect(firebaseAuthMocks.sendEmailVerification).toHaveBeenCalledTimes(2);
  });

  it("prefers backend password reset sender and falls back on 503", async () => {
    firebaseAuthMocks.sendPasswordResetEmail.mockResolvedValue(undefined);
    const svc = new FirebaseAuthService(fakeAuth);

    const okSender = vi.fn().mockResolvedValue(undefined);
    await svc.sendPasswordReset("  reset@ducks.audio ", okSender);
    expect(okSender).toHaveBeenCalledWith("reset@ducks.audio");
    expect(firebaseAuthMocks.sendPasswordResetEmail).not.toHaveBeenCalled();

    const unavailableSender = vi
      .fn()
      .mockRejectedValue(new AuthApiError(503, "email service not configured"));
    await svc.sendPasswordReset("  reset@ducks.audio ", unavailableSender);
    expect(firebaseAuthMocks.sendPasswordResetEmail).toHaveBeenCalledWith(
      fakeAuth,
      "reset@ducks.audio"
    );
  });

  it("updates user photoURL, forces token refresh, and returns updated session", async () => {
    const fakeUser = {
      uid: "fb-photo",
      email: "quack@ducks.audio",
      displayName: "DJ Quack",
      emailVerified: true,
      photoURL: "",
      getIdToken: vi.fn().mockResolvedValue("refreshed-tok"),
    };
    firebaseAuthMocks.updateProfile.mockImplementation(
      async (user: { photoURL: string }, patch: { photoURL?: string }) => {
        user.photoURL = patch.photoURL ?? "";
      }
    );
    const authWithUser = { currentUser: fakeUser } as never;
    const svc = new FirebaseAuthService(authWithUser);

    const updated = await svc.updateUserPhoto(
      "  https://duhruh.me/ducks/assets/avatars/neon-duck.svg  "
    );
    expect(firebaseAuthMocks.updateProfile).toHaveBeenCalledWith(fakeUser, {
      photoURL: "https://duhruh.me/ducks/assets/avatars/neon-duck.svg",
    });
    expect(fakeUser.getIdToken).toHaveBeenCalledWith(true);
    expect(updated.photoURL).toBe(
      "https://duhruh.me/ducks/assets/avatars/neon-duck.svg"
    );
    expect(updated.token).toBe("refreshed-tok");

    const cleared = await svc.updateUserPhoto("");
    expect(firebaseAuthMocks.updateProfile).toHaveBeenCalledWith(fakeUser, {
      photoURL: "",
    });
    expect(cleared.photoURL).toBe("");
  });

  it("rejects non-HTTPS avatar URLs and missing signed-in user", async () => {
    const fakeUser = {
      uid: "fb-photo",
      email: "quack@ducks.audio",
      displayName: "DJ Quack",
      emailVerified: true,
      photoURL: "",
      getIdToken: vi.fn().mockResolvedValue("tok"),
    };
    const svcWithUser = new FirebaseAuthService({ currentUser: fakeUser } as never);

    await expect(
      svcWithUser.updateUserPhoto("http://example.com/avatar.png")
    ).rejects.toThrow("https://");
    await expect(
      svcWithUser.updateUserPhoto("javascript:alert(1)")
    ).rejects.toThrow("https://");
    await expect(
      svcWithUser.updateUserPhoto("data:image/png;base64,abc")
    ).rejects.toThrow("https://");
    expect(firebaseAuthMocks.updateProfile).not.toHaveBeenCalled();

    const svcNoUser = new FirebaseAuthService({ currentUser: null } as never);
    await expect(
      svcNoUser.updateUserPhoto("https://example.com/avatar.png")
    ).rejects.toThrow("No signed-in user");
  });

  it("updates display name with validation and forced token refresh", async () => {
    const fakeUser = {
      uid: "fb-name",
      email: "quack@ducks.audio",
      displayName: "Old Name",
      emailVerified: true,
      photoURL: "",
      getIdToken: vi.fn().mockResolvedValue("name-tok"),
    };
    firebaseAuthMocks.updateProfile.mockImplementation(
      async (user: { displayName: string }, patch: { displayName?: string }) => {
        user.displayName = patch.displayName ?? "";
      }
    );
    const svc = new FirebaseAuthService({ currentUser: fakeUser } as never);

    await expect(svc.updateDisplayName("A")).rejects.toThrow("2 and 40");
    const updated = await svc.updateDisplayName("  New Duck  ");
    expect(firebaseAuthMocks.updateProfile).toHaveBeenCalledWith(fakeUser, {
      displayName: "New Duck",
    });
    expect(fakeUser.getIdToken).toHaveBeenCalledWith(true);
    expect(updated.username).toBe("New Duck");
    expect(updated.token).toBe("name-tok");
  });

  it("reauthenticates before changing password and deleting account", async () => {
    const fakeUser = {
      uid: "fb-sec",
      email: "quack@ducks.audio",
      displayName: "Duck",
      emailVerified: true,
      photoURL: "",
      getIdToken: vi.fn().mockResolvedValue("sec-tok"),
    };
    const calls: string[] = [];
    firebaseAuthMocks.emailAuthCredential.mockReturnValue({ providerId: "password" });
    firebaseAuthMocks.reauthenticateWithCredential.mockImplementation(async () => {
      calls.push("reauth");
    });
    firebaseAuthMocks.updatePassword.mockImplementation(async () => {
      calls.push("updatePassword");
    });
    firebaseAuthMocks.deleteUser.mockImplementation(async () => {
      calls.push("deleteUser");
    });

    const svc = new FirebaseAuthService({ currentUser: fakeUser } as never);
    await expect(svc.changePassword("oldpass", "short")).rejects.toThrow("8 characters");
    await svc.changePassword("oldpass", "NewStrongPass1!");
    expect(calls).toEqual(["reauth", "updatePassword"]);

    calls.length = 0;
    await svc.deleteAccount("oldpass", async () => {
      calls.push("backendDelete");
    });
    expect(calls).toEqual(["reauth", "backendDelete", "deleteUser"]);

    // Wrong password aborts before backend delete or Firebase deleteUser
    calls.length = 0;
    firebaseAuthMocks.reauthenticateWithCredential.mockRejectedValueOnce(
      new Error("auth/wrong-password")
    );
    await expect(
      svc.deleteAccount("badpass", async () => {
        calls.push("backendDelete");
      })
    ).rejects.toThrow("wrong-password");
    expect(calls).toEqual([]);
  });
});
