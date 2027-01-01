import { beforeEach, describe, expect, it, vi } from "vitest";

const firebaseAuthMocks = vi.hoisted(() => ({
  createUserWithEmailAndPassword: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  sendEmailVerification: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  updateProfile: vi.fn(),
  signOut: vi.fn(),
  getMultiFactorResolver: vi.fn(),
  multiFactor: vi.fn(),
  onIdTokenChanged: vi.fn(),
  assertionForSignIn: vi.fn(),
  assertionForEnrollment: vi.fn(),
  generateSecret: vi.fn(),
}));

vi.mock("firebase/auth", () => ({
  TotpMultiFactorGenerator: {
    FACTOR_ID: "totp",
    assertionForSignIn: firebaseAuthMocks.assertionForSignIn,
    assertionForEnrollment: firebaseAuthMocks.assertionForEnrollment,
    generateSecret: firebaseAuthMocks.generateSecret,
  },
  createUserWithEmailAndPassword:
    firebaseAuthMocks.createUserWithEmailAndPassword,
  getMultiFactorResolver: firebaseAuthMocks.getMultiFactorResolver,
  multiFactor: firebaseAuthMocks.multiFactor,
  onIdTokenChanged: firebaseAuthMocks.onIdTokenChanged,
  sendEmailVerification: firebaseAuthMocks.sendEmailVerification,
  sendPasswordResetEmail: firebaseAuthMocks.sendPasswordResetEmail,
  signInWithEmailAndPassword: firebaseAuthMocks.signInWithEmailAndPassword,
  signOut: firebaseAuthMocks.signOut,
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
});
