import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import ExtensionRoundedIcon from "@mui/icons-material/ExtensionRounded";
import LogoutRoundedIcon from "@mui/icons-material/LogoutRounded";
import PlaylistPlayRoundedIcon from "@mui/icons-material/PlaylistPlayRounded";
import StarRoundedIcon from "@mui/icons-material/StarRounded";
import SwitchAccountRoundedIcon from "@mui/icons-material/SwitchAccountRounded";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  LinearProgress,
  Paper,
  TextField,
  Typography,
} from "@mui/material";
import { jwtDecode } from "jwt-decode";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { isFirebaseAuthEnabled } from "../config/firebase";
import { enterDemoMode, signOutUser } from "../reducers/auth";
import FirebaseAuthService, {
  type MfaHintSummary,
  type TotpEnrollmentStart,
} from "../services/FirebaseAuthService";
import { services } from "../store";
import {
  selectAuth,
  selectDashboard,
  selectPlugins,
  selectSearch,
  useAppDispatch,
} from "../store/hooks";
import { DECK_COLORS } from "../theme";

const firebaseAuthService = new FirebaseAuthService();

interface AccountTokenClaims {
  email?: string;
  username?: string;
  name?: string;
  exp?: number;
  iat?: number;
}

interface TimeLeft {
  hours: number;
  minutes: number;
  seconds: number;
  progressPct: number;
}

const padDigit = (digit: number): string =>
  digit < 10 ? `0${digit}` : String(digit);

const calculateTimeLeft = (expSeconds?: number, iatSeconds?: number): TimeLeft => {
  if (!expSeconds) {
    return { hours: 0, minutes: 0, seconds: 0, progressPct: 0 };
  }
  const nowMs = Date.now();
  const expMs = expSeconds * 1000;
  const difference = expMs - nowMs;
  if (difference <= 0) {
    return { hours: 0, minutes: 0, seconds: 0, progressPct: 0 };
  }
  const totalWindowMs = iatSeconds
    ? Math.max(1, (expSeconds - iatSeconds) * 1000)
    : 60 * 60 * 1000;
  const progressPct = Math.max(0, Math.min(100, (difference / totalWindowMs) * 100));

  return {
    hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
    minutes: Math.floor((difference / 1000 / 60) % 60),
    seconds: Math.floor((difference / 1000) % 60),
    progressPct,
  };
};

function getInitials(name?: string, email?: string): string {
  const source = (name || email || "DU").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

const Account = () => {
  const auth = useSelector(selectAuth, shallowEqual);
  const dashboard = useSelector(selectDashboard, shallowEqual);
  const search = useSelector(selectSearch, shallowEqual);
  const plugins = useSelector(selectPlugins, shallowEqual);
  const dispatch = useAppDispatch();

  const claims = useMemo<AccountTokenClaims>(() => {
    if (!auth.token) {
      return {};
    }
    try {
      return jwtDecode<AccountTokenClaims>(auth.token);
    } catch {
      return {};
    }
  }, [auth.token]);

  const [timeLeft, setTimeLeft] = useState<TimeLeft>(() =>
    calculateTimeLeft(claims.exp, claims.iat)
  );

  useEffect(() => {
    setTimeLeft(calculateTimeLeft(claims.exp, claims.iat));
    if (!claims.exp) {
      return;
    }
    const interval = window.setInterval(() => {
      setTimeLeft(calculateTimeLeft(claims.exp, claims.iat));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [claims.exp, claims.iat]);

  const firebaseEnabled =
    isFirebaseAuthEnabled() &&
    auth.authProvider === "firebase" &&
    !auth.isOffline &&
    !auth.isDemo;

  const [securityMessage, setSecurityMessage] = useState<{
    severity: "success" | "error";
    text: string;
  } | null>(null);
  const [mfaFactors, setMfaFactors] = useState<MfaHintSummary[]>([]);
  const [totpSetup, setTotpSetup] = useState<TotpEnrollmentStart | null>(null);
  const [totpQrDataUrl, setTotpQrDataUrl] = useState<string>("");
  const [totpCode, setTotpCode] = useState<string>("");
  const [securityBusy, setSecurityBusy] = useState(false);

  useEffect(() => {
    if (!firebaseEnabled) {
      setMfaFactors([]);
      return;
    }
    setMfaFactors(firebaseAuthService.getEnrolledMfaFactors());
  }, [firebaseEnabled, auth.token]);

  const handleResendVerification = async () => {
    setSecurityBusy(true);
    setSecurityMessage(null);
    try {
      await firebaseAuthService.resendVerificationEmail((idToken) => {
        services.auth.setAccessToken(idToken);
        return services.auth.sendVerificationEmail();
      });
      setSecurityMessage({
        severity: "success",
        text: "Verification email sent. Check your inbox.",
      });
    } catch (err) {
      setSecurityMessage({
        severity: "error",
        text: err instanceof Error ? err.message : "Failed to send verification email",
      });
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleSendPasswordReset = async () => {
    const email = claims.email ?? auth.email;
    if (!email) {
      return;
    }
    setSecurityBusy(true);
    setSecurityMessage(null);
    try {
      await firebaseAuthService.sendPasswordReset(email, (targetEmail) =>
        services.auth.sendPasswordResetEmail(targetEmail)
      );
      setSecurityMessage({
        severity: "success",
        text: `Password reset email sent to ${email}.`,
      });
    } catch (err) {
      setSecurityMessage({
        severity: "error",
        text: err instanceof Error ? err.message : "Failed to send password reset email",
      });
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleStartTotp = async () => {
    setSecurityBusy(true);
    setSecurityMessage(null);
    try {
      const setup = await firebaseAuthService.startTotpEnrollment();
      const qrDataUrl = await QRCode.toDataURL(setup.qrCodeUrl, { width: 180, margin: 1 });
      setTotpSetup(setup);
      setTotpQrDataUrl(qrDataUrl);
      setTotpCode("");
    } catch (err) {
      setSecurityMessage({
        severity: "error",
        text: err instanceof Error ? err.message : "Could not start 2FA enrollment",
      });
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleFinishTotp = async () => {
    if (!totpSetup || !totpCode.trim()) {
      return;
    }
    setSecurityBusy(true);
    setSecurityMessage(null);
    try {
      await firebaseAuthService.finishTotpEnrollment(totpSetup.secret, totpCode);
      setTotpSetup(null);
      setTotpQrDataUrl("");
      setTotpCode("");
      setMfaFactors(firebaseAuthService.getEnrolledMfaFactors());
      setSecurityMessage({
        severity: "success",
        text: "Two-factor authentication (TOTP) enabled.",
      });
    } catch (err) {
      setSecurityMessage({
        severity: "error",
        text: err instanceof Error ? err.message : "Invalid verification code",
      });
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleUnenrollTotp = async (factorUid: string) => {
    setSecurityBusy(true);
    setSecurityMessage(null);
    try {
      await firebaseAuthService.unenrollTotp(factorUid);
      setMfaFactors(firebaseAuthService.getEnrolledMfaFactors());
      setSecurityMessage({
        severity: "success",
        text: "Two-factor authentication factor removed.",
      });
    } catch (err) {
      setSecurityMessage({
        severity: "error",
        text: err instanceof Error ? err.message : "Could not disable 2FA",
      });
    } finally {
      setSecurityBusy(false);
    }
  };

  const expiresFormatted = `${padDigit(timeLeft.hours)}h:${padDigit(
    timeLeft.minutes
  )}m:${padDigit(timeLeft.seconds)}s`;

  const displayName =
    claims.username ??
    claims.name ??
    auth.user.username ??
    (auth.isOffline ? "Local User" : "Ducks User");
  const displayEmail =
    claims.email ?? auth.email ?? (auth.isOffline ? "Local session (offline)" : "");
  const initials = getInitials(displayName, displayEmail);
  const roleLabel = auth.isDemo
    ? "PRO DEMO"
    : auth.isOffline
    ? "LOCAL"
    : (auth.user.role ?? "MEMBER").toUpperCase();

  const stats = [
    {
      label: "Saved Chains",
      value: dashboard.graphs.length,
      icon: <PlaylistPlayRoundedIcon sx={{ color: DECK_COLORS.blueLight }} />,
      accent: "rgba(41, 121, 255, 0.16)",
    },
    {
      label: "Favorites",
      value: search.favoriteUuids.length,
      icon: <StarRoundedIcon sx={{ color: DECK_COLORS.yellow }} />,
      accent: "rgba(255, 212, 59, 0.14)",
    },
    {
      label: "Loaded Plugins",
      value: plugins.plugins.length,
      icon: <ExtensionRoundedIcon sx={{ color: DECK_COLORS.ledGreen }} />,
      accent: "rgba(34, 197, 94, 0.14)",
    },
  ];

  return (
    <Box
      data-testid="account-settings-page"
      sx={{
        p: { xs: 2, md: 3 },
        maxWidth: "980px",
        display: "flex",
        flexDirection: "column",
        gap: 2.5,
      }}
    >
      <Typography variant="h4" sx={{ color: "#f8fafc" }}>
        Account
      </Typography>

      {/* Profile Hero Card */}
      <Card
        sx={{
          background:
            "linear-gradient(135deg, rgba(41, 121, 255, 0.16) 0%, rgba(24, 35, 58, 0.96) 55%, rgba(255, 212, 59, 0.08) 100%)",
          border: `1px solid ${DECK_COLORS.borderStrong}`,
        }}
      >
        <CardContent
          sx={{
            p: { xs: 2.5, sm: 3.5 },
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 2.5,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 2.5 }}>
            <Avatar
              sx={{
                width: 68,
                height: 68,
                borderRadius: "18px",
                fontSize: "1.5rem",
                fontWeight: 800,
                background: `linear-gradient(135deg, ${DECK_COLORS.blue} 0%, ${DECK_COLORS.blueDark} 100%)`,
                color: "#ffffff",
                border: `2px solid ${
                  auth.isDemo ? DECK_COLORS.yellow : "rgba(96, 165, 250, 0.5)"
                }`,
                boxShadow: auth.isDemo
                  ? "0 0 20px rgba(255, 212, 59, 0.28)"
                  : "0 6px 18px rgba(41, 121, 255, 0.3)",
              }}
            >
              {initials}
            </Avatar>
            <Box>
              <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
                <Typography variant="h5" sx={{ color: "#f8fafc" }}>
                  {displayName}
                </Typography>
                <Chip
                  size="small"
                  label={roleLabel}
                  sx={{
                    height: "21px",
                    fontSize: "0.64rem",
                    fontWeight: 800,
                    letterSpacing: "0.06em",
                    backgroundColor: "rgba(41, 121, 255, 0.18)",
                    color: "#bfdbfe",
                    border: "1px solid rgba(96, 165, 250, 0.3)",
                  }}
                />
                {auth.isDemo && (
                  <Chip
                    size="small"
                    label="DEMO ACCOUNT"
                    sx={{
                      height: "21px",
                      fontSize: "0.64rem",
                      fontWeight: 800,
                      letterSpacing: "0.06em",
                      backgroundColor: DECK_COLORS.yellow,
                      color: DECK_COLORS.shell,
                    }}
                  />
                )}
              </Box>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4 }}>
                {displayEmail}
              </Typography>
            </Box>
          </Box>

          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
            {(auth.isDemo || auth.isOffline) && (
              <Button
                variant="outlined"
                startIcon={<SwitchAccountRoundedIcon />}
                onClick={() => void dispatch(signOutUser())}
              >
                Switch Account
              </Button>
            )}
            <Button
              variant="outlined"
              color="error"
              startIcon={<LogoutRoundedIcon />}
              onClick={() => void dispatch(signOutUser())}
              sx={{
                borderColor: "rgba(244, 63, 94, 0.4)",
                "&:hover": {
                  borderColor: DECK_COLORS.red,
                  backgroundColor: "rgba(244, 63, 94, 0.12)",
                },
              }}
            >
              Sign Out
            </Button>
          </Box>
        </CardContent>
      </Card>

      {/* Quick Stats Row */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" },
          gap: 2,
        }}
      >
        {stats.map((stat) => (
          <Paper
            key={stat.label}
            sx={{
              p: 2.25,
              borderRadius: "14px",
              display: "flex",
              alignItems: "center",
              gap: 2,
              backgroundColor: DECK_COLORS.panel,
              border: `1px solid ${DECK_COLORS.border}`,
            }}
          >
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: "12px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: stat.accent,
              }}
            >
              {stat.icon}
            </Box>
            <Box>
              <Typography
                variant="h5"
                className="font-mono"
                sx={{ color: "#f8fafc", lineHeight: 1.1 }}
              >
                {stat.value}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {stat.label}
              </Typography>
            </Box>
          </Paper>
        ))}
      </Box>

      {/* Session Details Card */}
      <Card>
        <CardContent sx={{ p: 3 }}>
          <Typography variant="h6" sx={{ color: "#f8fafc", mb: 2 }}>
            Session Details
          </Typography>

          {auth.isDemo ? (
            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 2,
                p: 2,
                borderRadius: "12px",
                backgroundColor: "rgba(255, 212, 59, 0.08)",
                border: "1px solid rgba(255, 212, 59, 0.25)",
              }}
            >
              <Box>
                <Typography
                  variant="subtitle1"
                  sx={{ color: DECK_COLORS.yellowLight, fontWeight: 700 }}
                >
                  Local Demo Session
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Sample plugins, routing chains, community library entries, and
                  the animated LED spectrum analyzer are loaded locally with no
                  backend required.
                </Typography>
              </Box>
              <Button
                variant="outlined"
                onClick={() => void dispatch(signOutUser())}
              >
                Sign In to Account
              </Button>
            </Box>
          ) : auth.isOffline ? (
            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 2,
                p: 2,
                borderRadius: "12px",
                backgroundColor: "rgba(41, 121, 255, 0.08)",
                border: "1px solid rgba(96, 165, 250, 0.22)",
              }}
            >
              <Box>
                <Typography variant="subtitle1" sx={{ color: "#f8fafc", fontWeight: 600 }}>
                  Local / Offline Mode
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  You are using Ducks without a cloud account. Switch to Demo
                  Mode to preview sample chains or sign in anytime.
                </Typography>
              </Box>
              <Box sx={{ display: "flex", gap: 1 }}>
                <Button
                  variant="contained"
                  color="secondary"
                  startIcon={<AutoAwesomeRoundedIcon />}
                  onClick={() => dispatch(enterDemoMode())}
                  sx={{ color: DECK_COLORS.shell, fontWeight: 700 }}
                >
                  Explore Demo
                </Button>
                <Button variant="outlined" onClick={() => void dispatch(signOutUser())}>
                  Sign In
                </Button>
              </Box>
            </Box>
          ) : (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                  gap: 2,
                }}
              >
                <TextField
                  label="Email"
                  size="small"
                  fullWidth
                  value={claims.email ?? auth.email ?? ""}
                  disabled
                />
                <TextField
                  label="Username"
                  size="small"
                  fullWidth
                  value={claims.username ?? claims.name ?? auth.user.username ?? ""}
                  disabled
                />
              </Box>

              {firebaseEnabled && (
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
                  <Chip
                    size="small"
                    label={auth.emailVerified ? "Email Verified" : "Email Unverified"}
                    color={auth.emailVerified ? "success" : "warning"}
                    variant="outlined"
                  />
                  {!auth.emailVerified && (
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={securityBusy}
                      onClick={() => void handleResendVerification()}
                    >
                      Resend Verification Email
                    </Button>
                  )}
                </Box>
              )}

              <Box>
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    mb: 0.75,
                  }}
                >
                  <Typography variant="body2" color="text.secondary">
                    Session Expires In
                  </Typography>
                  <Typography
                    className="font-mono"
                    data-testid="expires-in"
                    sx={{
                      fontSize: "0.85rem",
                      fontWeight: 700,
                      color: DECK_COLORS.blueLight,
                    }}
                  >
                    {expiresFormatted}
                  </Typography>
                </Box>
                <LinearProgress
                  variant="determinate"
                  value={timeLeft.progressPct}
                  sx={{ height: 8 }}
                />
              </Box>
            </Box>
          )}
        </CardContent>
      </Card>

      {firebaseEnabled && (
        <Card data-testid="account-security-card">
          <CardContent sx={{ p: 3, display: "flex", flexDirection: "column", gap: 2 }}>
            <Typography variant="h6" sx={{ color: "#f8fafc" }}>
              Security &amp; Two-Factor Authentication
            </Typography>

            {securityMessage && (
              <Alert severity={securityMessage.severity}>
                {securityMessage.text}
              </Alert>
            )}

            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 2,
                p: 2,
                borderRadius: "12px",
                backgroundColor: DECK_COLORS.panel,
                border: `1px solid ${DECK_COLORS.border}`,
              }}
            >
              <Box>
                <Typography variant="subtitle2" sx={{ color: "#f8fafc" }}>
                  Password Reset
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Send a secure reset link to your registered email address.
                </Typography>
              </Box>
              <Button
                variant="outlined"
                disabled={securityBusy}
                onClick={() => void handleSendPasswordReset()}
              >
                Send Password Reset Email
              </Button>
            </Box>

            <Box
              sx={{
                display: "flex",
                flexDirection: "column",
                gap: 2,
                p: 2,
                borderRadius: "12px",
                backgroundColor: DECK_COLORS.panel,
                border: `1px solid ${DECK_COLORS.border}`,
              }}
            >
              <Box
                sx={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 2,
                }}
              >
                <Box>
                  <Typography variant="subtitle2" sx={{ color: "#f8fafc" }}>
                    Authenticator App (TOTP 2FA)
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Protect your account with Google Authenticator, 1Password, or Authy.
                  </Typography>
                </Box>
                {mfaFactors.length === 0 && !totpSetup && (
                  <Button
                    variant="contained"
                    disabled={securityBusy}
                    onClick={() => void handleStartTotp()}
                  >
                    Enable 2FA
                  </Button>
                )}
              </Box>

              {mfaFactors.map((factor) => (
                <Box
                  key={factor.uid}
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 2,
                  }}
                >
                  <Chip
                    size="small"
                    color="success"
                    variant="outlined"
                    label={`${factor.displayName} (Enabled)`}
                  />
                  <Button
                    size="small"
                    color="error"
                    variant="outlined"
                    disabled={securityBusy}
                    onClick={() => void handleUnenrollTotp(factor.uid)}
                  >
                    Remove
                  </Button>
                </Box>
              ))}

              {totpSetup && (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center" }}>
                    {totpQrDataUrl && (
                      <Box
                        component="img"
                        src={totpQrDataUrl}
                        alt="TOTP QR code"
                        sx={{
                          width: 160,
                          height: 160,
                          borderRadius: "8px",
                          backgroundColor: "#ffffff",
                          p: 1,
                        }}
                      />
                    )}
                    <Box sx={{ flex: 1, minWidth: "200px" }}>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                        Scan this QR code with your authenticator app, or enter the secret key manually:
                      </Typography>
                      <Typography
                        className="font-mono"
                        sx={{
                          fontSize: "0.8rem",
                          color: DECK_COLORS.yellowLight,
                          wordBreak: "break-all",
                          mb: 1.5,
                        }}
                      >
                        {totpSetup.secretKey}
                      </Typography>
                      <Box sx={{ display: "flex", gap: 1, alignItems: "center" }}>
                        <TextField
                          label="6-digit code"
                          size="small"
                          value={totpCode}
                          onChange={(e) => setTotpCode(e.target.value)}
                          inputProps={{ inputMode: "numeric", maxLength: 6 }}
                        />
                        <Button
                          variant="contained"
                          disabled={securityBusy || totpCode.trim().length < 6}
                          onClick={() => void handleFinishTotp()}
                        >
                          Verify &amp; Enable
                        </Button>
                        <Button
                          variant="text"
                          onClick={() => {
                            setTotpSetup(null);
                            setTotpQrDataUrl("");
                            setTotpCode("");
                          }}
                        >
                          Cancel
                        </Button>
                      </Box>
                    </Box>
                  </Box>
                </Box>
              )}
            </Box>
          </CardContent>
        </Card>
      )}
    </Box>
  );
};

export default Account;
