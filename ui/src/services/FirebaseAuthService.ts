import {
  EmailAuthProvider,
  TotpMultiFactorGenerator,
  createUserWithEmailAndPassword,
  deleteUser,
  getMultiFactorResolver,
  multiFactor,
  onIdTokenChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
  type Auth,
  type MultiFactorError,
  type MultiFactorInfo,
  type MultiFactorResolver,
  type TotpSecret,
  type User,
} from "firebase/auth";
import { getFirebaseAuth } from "../config/firebase";
import { validateAvatarUrl } from "../data/avatarPresets";
import { AuthApiError } from "./AuthService";

function isBackendEmailUnavailable(err: unknown): boolean {
  if (err instanceof AuthApiError) {
    return err.status === 404 || err.status === 503;
  }
  return (
    err instanceof Error &&
    err.message === "Auth service endpoint is not configured"
  );
}

export interface FirebaseSessionResult {
  token: string;
  email: string;
  username: string;
  emailVerified: boolean;
  uid: string;
  photoURL: string;
}

export interface TotpEnrollmentStart {
  secret: TotpSecret;
  secretKey: string;
  qrCodeUrl: string;
}

export interface MfaHintSummary {
  uid: string;
  displayName: string;
  factorId: string;
}

export class MfaRequiredError extends Error {
  readonly resolver: MultiFactorResolver;
  readonly hints: MfaHintSummary[];

  constructor(resolver: MultiFactorResolver) {
    super("Two-factor authentication code required");
    this.name = "MfaRequiredError";
    this.resolver = resolver;
    this.hints = resolver.hints.map((hint: MultiFactorInfo) => ({
      uid: hint.uid,
      displayName: hint.displayName || "Authenticator App",
      factorId: hint.factorId,
    }));
  }
}

function requireAuth(injected?: Auth | null): Auth {
  const auth = injected ?? getFirebaseAuth();
  if (!auth) {
    throw new Error("Firebase Authentication is not configured");
  }
  return auth;
}

function toSessionResult(user: User, token: string): FirebaseSessionResult {
  const email = user.email ?? "";
  const fallbackName = email.includes("@") ? email.split("@")[0] : "Ducks User";
  return {
    token,
    email,
    username: user.displayName || fallbackName,
    emailVerified: Boolean(user.emailVerified),
    uid: user.uid,
    photoURL: user.photoURL || "",
  };
}

function isMultiFactorError(err: unknown): err is MultiFactorError {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "auth/multi-factor-auth-required"
  );
}

let pendingResolver: MultiFactorResolver | null = null;

export function getPendingMfaResolver(): MultiFactorResolver | null {
  return pendingResolver;
}

export function clearPendingMfaResolver(): void {
  pendingResolver = null;
}

class FirebaseAuthService {
  private readonly injectedAuth?: Auth | null;

  constructor(auth?: Auth | null) {
    this.injectedAuth = auth;
  }

  private getAuth(): Auth {
    return requireAuth(this.injectedAuth);
  }

  signUp = async (
    email: string,
    username: string,
    rawPassword: string,
    sendVerificationViaBackend?: (idToken: string) => Promise<void>
  ): Promise<FirebaseSessionResult> => {
    const auth = this.getAuth();
    const cred = await createUserWithEmailAndPassword(auth, email, rawPassword);
    if (username.trim()) {
      await updateProfile(cred.user, { displayName: username.trim() });
    }
    const token = await cred.user.getIdToken(true);
    try {
      if (sendVerificationViaBackend) {
        try {
          await sendVerificationViaBackend(token);
        } catch (err) {
          if (isBackendEmailUnavailable(err)) {
            await sendEmailVerification(cred.user);
          } else {
            throw err;
          }
        }
      } else {
        await sendEmailVerification(cred.user);
      }
    } catch {
      // Verification email failures should not block account creation.
    }
    return toSessionResult(cred.user, token);
  };

  signIn = async (
    email: string,
    rawPassword: string
  ): Promise<FirebaseSessionResult> => {
    const auth = this.getAuth();
    try {
      const cred = await signInWithEmailAndPassword(auth, email, rawPassword);
      pendingResolver = null;
      const token = await cred.user.getIdToken();
      return toSessionResult(cred.user, token);
    } catch (err) {
      if (isMultiFactorError(err)) {
        const resolver = getMultiFactorResolver(auth, err);
        pendingResolver = resolver;
        throw new MfaRequiredError(resolver);
      }
      throw err;
    }
  };

  resolveTotpSignIn = async (
    code: string,
    totpHintUid?: string,
    resolverOverride?: MultiFactorResolver
  ): Promise<FirebaseSessionResult> => {
    const resolver = resolverOverride ?? pendingResolver;
    if (!resolver) {
      throw new Error("No pending two-factor authentication challenge");
    }
    const hint =
      resolver.hints.find(
        (h) =>
          h.factorId === TotpMultiFactorGenerator.FACTOR_ID &&
          (!totpHintUid || h.uid === totpHintUid)
      ) ?? resolver.hints[0];
    if (!hint) {
      throw new Error("No authenticator factor found on this account");
    }
    const assertion = TotpMultiFactorGenerator.assertionForSignIn(
      hint.uid,
      code.trim()
    );
    const cred = await resolver.resolveSignIn(assertion);
    pendingResolver = null;
    const token = await cred.user.getIdToken();
    return toSessionResult(cred.user, token);
  };

  sendPasswordReset = async (
    email: string,
    sendResetViaBackend?: (email: string) => Promise<void>
  ): Promise<void> => {
    const auth = this.getAuth();
    const target = email.trim();
    if (sendResetViaBackend) {
      try {
        await sendResetViaBackend(target);
        return;
      } catch (err) {
        if (!isBackendEmailUnavailable(err)) {
          throw err;
        }
      }
    }
    await sendPasswordResetEmail(auth, target);
  };

  resendVerificationEmail = async (
    sendVerificationViaBackend?: (idToken: string) => Promise<void>
  ): Promise<void> => {
    const auth = this.getAuth();
    if (!auth.currentUser) {
      throw new Error("No signed-in user");
    }
    if (sendVerificationViaBackend) {
      const token = await auth.currentUser.getIdToken();
      try {
        await sendVerificationViaBackend(token);
        return;
      } catch (err) {
        if (!isBackendEmailUnavailable(err)) {
          throw err;
        }
      }
    }
    await sendEmailVerification(auth.currentUser);
  };

  updateUserPhoto = async (photoURL: string): Promise<FirebaseSessionResult> => {
    const validation = validateAvatarUrl(photoURL);
    if (!validation.valid) {
      throw new Error(validation.error ?? "Invalid avatar URL");
    }
    const auth = this.getAuth();
    const user = auth.currentUser;
    if (!user) {
      throw new Error("No signed-in user");
    }
    await updateProfile(user, { photoURL: validation.normalized });
    const token = await user.getIdToken(true);
    return {
      ...toSessionResult(user, token),
      photoURL: validation.normalized,
    };
  };

  updateDisplayName = async (
    username: string
  ): Promise<FirebaseSessionResult> => {
    const trimmed = username.trim();
    if (trimmed.length < 2 || trimmed.length > 40) {
      throw new Error("Username must be between 2 and 40 characters.");
    }
    const auth = this.getAuth();
    const user = auth.currentUser;
    if (!user) {
      throw new Error("No signed-in user");
    }
    await updateProfile(user, { displayName: trimmed });
    const token = await user.getIdToken(true);
    return {
      ...toSessionResult(user, token),
      username: trimmed,
    };
  };

  changePassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<void> => {
    if (!currentPassword) {
      throw new Error("Current password is required.");
    }
    if (newPassword.length < 8) {
      throw new Error("New password must be at least 8 characters.");
    }
    const auth = this.getAuth();
    const user = auth.currentUser;
    if (!user || !user.email) {
      throw new Error("No signed-in email user");
    }
    const credential = EmailAuthProvider.credential(
      user.email,
      currentPassword
    );
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
  };

  deleteAccount = async (
    currentPassword: string,
    onVerifiedBeforeDelete?: () => Promise<void>
  ): Promise<void> => {
    if (!currentPassword) {
      throw new Error("Current password is required.");
    }
    const auth = this.getAuth();
    const user = auth.currentUser;
    if (!user || !user.email) {
      throw new Error("No signed-in email user");
    }
    const credential = EmailAuthProvider.credential(
      user.email,
      currentPassword
    );
    await reauthenticateWithCredential(user, credential);
    if (onVerifiedBeforeDelete) {
      await onVerifiedBeforeDelete();
    }
    await deleteUser(user);
    pendingResolver = null;
  };

  startTotpEnrollment = async (): Promise<TotpEnrollmentStart> => {
    const auth = this.getAuth();
    const user = auth.currentUser;
    if (!user) {
      throw new Error("No signed-in user");
    }
    const session = await multiFactor(user).getSession();
    const secret = await TotpMultiFactorGenerator.generateSecret(session);
    const accountLabel = user.email || user.displayName || "Ducks User";
    return {
      secret,
      secretKey: secret.secretKey,
      qrCodeUrl: secret.generateQrCodeUrl(accountLabel, "Ducks"),
    };
  };

  finishTotpEnrollment = async (
    secret: TotpSecret,
    code: string,
    displayName = "Authenticator App"
  ): Promise<void> => {
    const auth = this.getAuth();
    const user = auth.currentUser;
    if (!user) {
      throw new Error("No signed-in user");
    }
    const assertion = TotpMultiFactorGenerator.assertionForEnrollment(
      secret,
      code.trim()
    );
    await multiFactor(user).enroll(assertion, displayName);
  };

  unenrollTotp = async (factorUid: string): Promise<void> => {
    const auth = this.getAuth();
    const user = auth.currentUser;
    if (!user) {
      throw new Error("No signed-in user");
    }
    await multiFactor(user).unenroll(factorUid);
  };

  getEnrolledMfaFactors = (): MfaHintSummary[] => {
    const auth = getFirebaseAuth();
    const user = auth?.currentUser;
    if (!user) {
      return [];
    }
    return multiFactor(user).enrolledFactors.map((factor) => ({
      uid: factor.uid,
      displayName: factor.displayName || "Authenticator App",
      factorId: factor.factorId,
    }));
  };

  signOut = async (): Promise<void> => {
    const auth = this.injectedAuth ?? getFirebaseAuth();
    pendingResolver = null;
    if (!auth) {
      return;
    }
    await firebaseSignOut(auth);
  };

  refreshIdToken = async (
    forceRefresh = false
  ): Promise<FirebaseSessionResult | null> => {
    const auth = this.injectedAuth ?? getFirebaseAuth();
    if (!auth) {
      return null;
    }
    if (typeof auth.authStateReady === "function") {
      await auth.authStateReady();
    }
    const user = auth.currentUser;
    if (!user) {
      return null;
    }
    const token = await user.getIdToken(forceRefresh);
    return toSessionResult(user, token);
  };

  subscribeToTokenChanges = (
    callback: (session: FirebaseSessionResult | null) => void
  ): (() => void) => {
    const auth = this.injectedAuth ?? getFirebaseAuth();
    if (!auth) {
      return () => {};
    }
    let cancelled = false;
    let initialReady = typeof auth.authStateReady !== "function";
    if (typeof auth.authStateReady === "function") {
      void auth.authStateReady().then(
        () => {
          initialReady = true;
        },
        () => {
          initialReady = true;
        }
      );
    }
    const unsubscribe = onIdTokenChanged(auth, (user) => {
      if (cancelled) {
        return;
      }
      if (!user) {
        if (initialReady) {
          callback(null);
        }
        return;
      }
      void user.getIdToken().then(
        (token) => {
          if (!cancelled) {
            callback(toSessionResult(user, token));
          }
        },
        () => {
          if (!cancelled && initialReady) {
            callback(null);
          }
        }
      );
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  };
}

export default FirebaseAuthService;
