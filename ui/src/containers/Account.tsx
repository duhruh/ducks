import CloudDoneRoundedIcon from "@mui/icons-material/CloudDoneRounded";
import CloudDownloadRoundedIcon from "@mui/icons-material/CloudDownloadRounded";
import CloudSyncRoundedIcon from "@mui/icons-material/CloudSyncRounded";
import CloudUploadRoundedIcon from "@mui/icons-material/CloudUploadRounded";
import DeleteForeverRoundedIcon from "@mui/icons-material/DeleteForeverRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import ExtensionRoundedIcon from "@mui/icons-material/ExtensionRounded";
import LinkRoundedIcon from "@mui/icons-material/LinkRounded";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import LogoutRoundedIcon from "@mui/icons-material/LogoutRounded";
import PhotoCameraRoundedIcon from "@mui/icons-material/PhotoCameraRounded";
import PlaylistPlayRoundedIcon from "@mui/icons-material/PlaylistPlayRounded";
import PublicRoundedIcon from "@mui/icons-material/PublicRounded";
import StarRoundedIcon from "@mui/icons-material/StarRounded";
import SwitchAccountRoundedIcon from "@mui/icons-material/SwitchAccountRounded";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  LinearProgress,
  Paper,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { jwtDecode } from "jwt-decode";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import AvatarPickerDialog from "../components/AvatarPickerDialog";
import PublishChainDialog, {
  type PublishChainPayload,
} from "../components/PublishChainDialog";
import UserAvatar from "../components/UserAvatar";
import { isFirebaseAuthEnabled } from "../config/firebase";
import { getUserInitials } from "../data/avatarPresets";
import {
  buildChainShareWebUrl,
  buildCreatorProfileWebUrl,
} from "../utils/deepLinks";
import {
  changeUserPassword,
  deleteCurrentAccount,
  signOutUser,
  updateDisplayName,
  updateUserPhoto,
} from "../reducers/auth";
import {
  pullCloudPreferences,
  pushCloudPreferences,
  syncCloudChains,
  toggleCloudGraphPublished,
} from "../reducers/dashboard";
import FirebaseAuthService, {
  type MfaHintSummary,
  type TotpEnrollmentStart,
} from "../services/FirebaseAuthService";
import { services } from "../store";
import {
  selectAuth,
  selectDashboard,
  selectMidi,
  selectMixer,
  selectPlugins,
  selectSearch,
  useAppDispatch,
} from "../store/hooks";
import { DECK_COLORS } from "../theme";
import type { OwnedGraph } from "../types/models";

const firebaseAuthService = new FirebaseAuthService();

interface AccountTokenClaims {
  email?: string;
  username?: string;
  name?: string;
  picture?: string;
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

const Account = () => {
  const auth = useSelector(selectAuth, shallowEqual);
  const dashboard = useSelector(selectDashboard, shallowEqual);
  const mixer = useSelector(selectMixer, shallowEqual);
  const midi = useSelector(selectMidi, shallowEqual);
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
  const [avatarDialogOpen, setAvatarDialogOpen] = useState(false);
  const [avatarMessage, setAvatarMessage] = useState<{
    severity: "success" | "error";
    text: string;
  } | null>(null);
  const [usernameInput, setUsernameInput] = useState("");
  const [usernameBusy, setUsernameBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{
    severity: "success" | "error";
    text: string;
  } | null>(null);
  const [syncMessage, setSyncMessage] = useState<{
    severity: "success" | "error";
    text: string;
  } | null>(null);
  const [publishingUuid, setPublishingUuid] = useState<string | null>(null);
  const [editingListing, setEditingListing] = useState<OwnedGraph | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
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

  const handleSaveAvatar = async (nextUrl: string) => {
    await dispatch(updateUserPhoto(nextUrl)).unwrap();
    setAvatarMessage({
      severity: "success",
      text: nextUrl
        ? "Profile picture updated."
        : "Profile picture reset to initials.",
    });
  };

  const expiresFormatted = `${padDigit(timeLeft.hours)}h:${padDigit(
    timeLeft.minutes
  )}m:${padDigit(timeLeft.seconds)}s`;

  const displayName =
    auth.user.username ??
    claims.username ??
    claims.name ??
    (auth.isOffline ? "Local User" : "Ducks User");
  const displayEmail =
    claims.email ?? auth.email ?? (auth.isOffline ? "Local session (offline)" : "");
  const initials = getUserInitials(displayName, displayEmail);
  const currentPhotoURL =
    auth.user.photoURL !== undefined ? auth.user.photoURL : claims.picture ?? "";

  useEffect(() => {
    setUsernameInput(displayName);
  }, [displayName]);

  const trimmedUsernameInput = usernameInput.trim();
  const usernameChanged =
    trimmedUsernameInput !== displayName.trim();
  const usernameValid =
    trimmedUsernameInput.length >= 2 && trimmedUsernameInput.length <= 40;

  const handleSaveUsername = async () => {
    if (!usernameChanged || !usernameValid) {
      return;
    }
    setUsernameBusy(true);
    setProfileMessage(null);
    try {
      await dispatch(updateDisplayName(trimmedUsernameInput)).unwrap();
      setProfileMessage({
        severity: "success",
        text: "Display name updated.",
      });
    } catch (err) {
      setProfileMessage({
        severity: "error",
        text: err instanceof Error ? err.message : "Failed to update display name.",
      });
    } finally {
      setUsernameBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncMessage(null);
    try {
      const result = await dispatch(syncCloudChains()).unwrap();
      setSyncMessage({
        severity: "success",
        text: `Synced ${result.cloudGraphs.length} cloud ${
          result.cloudGraphs.length === 1 ? "chain" : "chains"
        }.`,
      });
    } catch (err) {
      setSyncMessage({
        severity: "error",
        text: err instanceof Error ? err.message : "Cloud sync failed.",
      });
    }
  };

  const handleTogglePublished = async (uuid: string, nextPublished: boolean) => {
    setPublishingUuid(uuid);
    setSyncMessage(null);
    try {
      await dispatch(
        toggleCloudGraphPublished({ uuid, published: nextPublished })
      ).unwrap();
      setSyncMessage({
        severity: "success",
        text: nextPublished
          ? "Chain published to Discover."
          : "Chain set to private.",
      });
    } catch (err) {
      setSyncMessage({
        severity: "error",
        text: err instanceof Error ? err.message : "Could not update chain visibility.",
      });
    } finally {
      setPublishingUuid(null);
    }
  };

  const handleCopyProfileLink = async () => {
    const profileUrl = buildCreatorProfileWebUrl({
      uuid: auth.user.uuid,
      username: displayName,
    });
    try {
      await navigator.clipboard.writeText(profileUrl);
      setProfileMessage({
        severity: "success",
        text: "Public creator profile link copied to clipboard.",
      });
    } catch {
      setProfileMessage({
        severity: "error",
        text: `Could not copy link automatically. Profile URL: ${profileUrl}`,
      });
    }
  };

  const handleCopyShareLink = async (uuid: string) => {
    const shareUrl = buildChainShareWebUrl(uuid);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setSyncMessage({
        severity: "success",
        text: "Share link copied to clipboard.",
      });
    } catch {
      setSyncMessage({
        severity: "error",
        text: `Could not copy link automatically. Share URL: ${shareUrl}`,
      });
    }
  };

  const handleSaveListing = async (payload: PublishChainPayload) => {
    if (!editingListing?.uuid) return;
    setPublishingUuid(editingListing.uuid);
    setSyncMessage(null);
    try {
      await dispatch(
        toggleCloudGraphPublished({
          uuid: editingListing.uuid,
          name: payload.name,
          description: payload.description,
          tags: payload.tags,
          published: payload.published,
        })
      ).unwrap();
      setSyncMessage({
        severity: "success",
        text: "Discover listing updated.",
      });
    } finally {
      setPublishingUuid(null);
    }
  };

  const handlePushPrefs = async () => {
    setSyncMessage(null);
    try {
      await dispatch(pushCloudPreferences()).unwrap();
      setSyncMessage({
        severity: "success",
        text: "Workspace layout, mixer, and bindings pushed to cloud.",
      });
    } catch (err) {
      setSyncMessage({
        severity: "error",
        text: err instanceof Error ? err.message : "Failed to push workspace layout.",
      });
    }
  };

  const handlePullPrefs = async () => {
    setSyncMessage(null);
    try {
      const res = await dispatch(pullCloudPreferences()).unwrap();
      setSyncMessage({
        severity: "success",
        text: res.applied
          ? "Workspace layout restored from cloud."
          : "No saved cloud layout found yet.",
      });
    } catch (err) {
      setSyncMessage({
        severity: "error",
        text: err instanceof Error ? err.message : "Failed to pull workspace layout.",
      });
    }
  };

  const handleChangePassword = async () => {
    if (!currentPassword) {
      setSecurityMessage({
        severity: "error",
        text: "Enter your current password.",
      });
      return;
    }
    if (newPassword.length < 8) {
      setSecurityMessage({
        severity: "error",
        text: "New password must be at least 8 characters.",
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setSecurityMessage({
        severity: "error",
        text: "New passwords do not match.",
      });
      return;
    }
    setSecurityBusy(true);
    setSecurityMessage(null);
    try {
      await dispatch(
        changeUserPassword({ currentPassword, newPassword })
      ).unwrap();
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setSecurityMessage({
        severity: "success",
        text: "Password updated successfully.",
      });
    } catch (err) {
      setSecurityMessage({
        severity: "error",
        text: err instanceof Error ? err.message : "Failed to update password.",
      });
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (deleteConfirmText.trim() !== "DELETE" || !deletePassword) {
      return;
    }
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await dispatch(deleteCurrentAccount(deletePassword)).unwrap();
      setDeleteDialogOpen(false);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "Could not delete account."
      );
    } finally {
      setDeleteBusy(false);
    }
  };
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

      {avatarMessage && (
        <Alert
          severity={avatarMessage.severity}
          onClose={() => setAvatarMessage(null)}
        >
          {avatarMessage.text}
        </Alert>
      )}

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
            {firebaseEnabled ? (
              <Tooltip title="Change profile picture" arrow>
                <ButtonBase
                  onClick={() => setAvatarDialogOpen(true)}
                  aria-label="Change profile picture"
                  data-testid="account-avatar-button"
                  sx={{
                    position: "relative",
                    borderRadius: "18px",
                    "&:hover .avatar-edit-badge": {
                      backgroundColor: DECK_COLORS.blue,
                      color: "#ffffff",
                    },
                  }}
                >
                  <UserAvatar
                    testId="account-user-avatar"
                    photoURL={currentPhotoURL}
                    initials={initials}
                    size={68}
                    borderRadius="18px"
                    border="2px solid rgba(96, 165, 250, 0.5)"
                    boxShadow="0 6px 18px rgba(41, 121, 255, 0.3)"
                  />
                  <Box
                    className="avatar-edit-badge"
                    sx={{
                      position: "absolute",
                      right: -4,
                      bottom: -4,
                      width: 24,
                      height: 24,
                      borderRadius: "50%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: DECK_COLORS.shell,
                      color: "#cbd5e1",
                      border: `2px solid ${DECK_COLORS.panel}`,
                      transition: "background-color 0.15s ease, color 0.15s ease",
                    }}
                  >
                    <PhotoCameraRoundedIcon sx={{ fontSize: 13 }} />
                  </Box>
                </ButtonBase>
              </Tooltip>
            ) : (
              <UserAvatar
                testId="account-user-avatar"
                photoURL={currentPhotoURL}
                initials={initials}
                size={68}
                borderRadius="18px"
                border={`2px solid ${
                  auth.isDemo ? DECK_COLORS.yellow : "rgba(96, 165, 250, 0.5)"
                }`}
                boxShadow={
                  auth.isDemo
                    ? "0 0 20px rgba(255, 212, 59, 0.28)"
                    : "0 6px 18px rgba(41, 121, 255, 0.3)"
                }
              />
            )}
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
            {firebaseEnabled && (
              <>
                <Button
                  variant="outlined"
                  startIcon={<LinkRoundedIcon />}
                  onClick={() => void handleCopyProfileLink()}
                  data-testid="account-copy-profile-link"
                >
                  Copy Profile Link
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<PhotoCameraRoundedIcon />}
                  onClick={() => setAvatarDialogOpen(true)}
                  data-testid="account-change-avatar-button"
                >
                  Change Avatar
                </Button>
              </>
            )}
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
                  You are using Ducks without a cloud account. Sign in anytime
                  to sync and share audio chains.
                </Typography>
              </Box>
              <Box sx={{ display: "flex", gap: 1 }}>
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
                <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
                  <TextField
                    label="Username"
                    size="small"
                    fullWidth
                    value={firebaseEnabled ? usernameInput : displayName}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    disabled={!firebaseEnabled || usernameBusy}
                    error={
                      firebaseEnabled &&
                      trimmedUsernameInput.length > 0 &&
                      !usernameValid
                    }
                    helperText={
                      firebaseEnabled &&
                      trimmedUsernameInput.length > 0 &&
                      !usernameValid
                        ? "Must be 2–40 characters."
                        : undefined
                    }
                    inputProps={{ "data-testid": "account-username-input" }}
                  />
                  {firebaseEnabled && (
                    <Button
                      variant="outlined"
                      size="small"
                      disabled={usernameBusy || !usernameChanged || !usernameValid}
                      onClick={() => void handleSaveUsername()}
                      data-testid="account-save-username-button"
                      sx={{ height: 40, whiteSpace: "nowrap", flexShrink: 0 }}
                    >
                      Save Name
                    </Button>
                  )}
                </Box>
              </Box>

              {profileMessage && (
                <Alert
                  severity={profileMessage.severity}
                  onClose={() => setProfileMessage(null)}
                >
                  {profileMessage.text}
                </Alert>
              )}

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
        <Card data-testid="account-cloud-sync-card">
          <CardContent sx={{ p: 3, display: "flex", flexDirection: "column", gap: 2 }}>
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
                <Typography variant="h6" sx={{ color: "#f8fafc" }}>
                  Cloud Sync &amp; Published Chains
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Keep your custom chains and favorites synced across devices and publish your best patches to Discover.
                </Typography>
              </Box>
              <Button
                variant="outlined"
                startIcon={<CloudSyncRoundedIcon />}
                disabled={dashboard.isSyncingCloud}
                onClick={() => void handleSyncNow()}
                data-testid="account-sync-now-button"
              >
                {dashboard.isSyncingCloud ? "Syncing..." : "Sync Now"}
              </Button>
            </Box>

            {syncMessage && (
              <Alert
                severity={syncMessage.severity}
                onClose={() => setSyncMessage(null)}
              >
                {syncMessage.text}
              </Alert>
            )}

            {dashboard.cloudSyncError && !syncMessage && (
              <Alert severity="error">{dashboard.cloudSyncError}</Alert>
            )}

            <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5 }}>
              <Chip
                size="small"
                icon={<CloudDoneRoundedIcon sx={{ fontSize: "15px !important" }} />}
                label={`${dashboard.cloudGraphs.length} Synced ${
                  dashboard.cloudGraphs.length === 1 ? "Chain" : "Chains"
                }`}
                sx={{
                  backgroundColor: "rgba(34, 197, 94, 0.12)",
                  color: "#86efac",
                  border: "1px solid rgba(34, 197, 94, 0.3)",
                }}
              />
              <Chip
                size="small"
                icon={<StarRoundedIcon sx={{ fontSize: "15px !important" }} />}
                label={`${search.favoriteUuids.length} Cloud Favorites`}
                sx={{
                  backgroundColor: "rgba(255, 212, 59, 0.12)",
                  color: DECK_COLORS.yellowLight,
                  border: "1px solid rgba(255, 212, 59, 0.28)",
                }}
              />
              {dashboard.lastCloudSyncAt && (
                <Typography variant="caption" color="text.secondary">
                  Last synced{" "}
                  {new Date(dashboard.lastCloudSyncAt).toLocaleTimeString()}
                </Typography>
              )}
            </Box>

            {dashboard.cloudGraphs.length > 0 ? (
              <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                {dashboard.cloudGraphs.map((item) => {
                  const id = item.uuid ?? item.graph?.id ?? item.name;
                  const isPub = Boolean(item.published);
                  return (
                    <Box
                      key={id}
                      sx={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 1.5,
                        px: 2,
                        py: 1.25,
                        borderRadius: "10px",
                        backgroundColor: DECK_COLORS.panel,
                        border: `1px solid ${DECK_COLORS.border}`,
                      }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="subtitle2" sx={{ color: "#f8fafc" }} noWrap>
                          {item.name || item.graph?.id || "Untitled Chain"}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {item.graph?.nodes?.length ?? 0} nodes ·{" "}
                          {isPub ? "Visible in Discover" : "Private to your account"}
                        </Typography>
                      </Box>
                      {item.uuid && (
                        <Box sx={{ display: "flex", gap: 1, alignItems: "center" }}>
                          {isPub && (
                            <Tooltip title="Copy share link">
                              <IconButton
                                size="small"
                                aria-label="copy share link"
                                onClick={() => void handleCopyShareLink(item.uuid!)}
                                data-testid={`cloud-graph-share-${item.uuid}`}
                                sx={{
                                  color: "#93c5fd",
                                  border: `1px solid ${DECK_COLORS.borderStrong}`,
                                  "&:hover": {
                                    borderColor: DECK_COLORS.blueLight,
                                    backgroundColor: "rgba(41, 121, 255, 0.12)",
                                  },
                                }}
                              >
                                <LinkRoundedIcon sx={{ fontSize: 16 }} />
                              </IconButton>
                            </Tooltip>
                          )}
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<EditRoundedIcon sx={{ fontSize: 15 }} />}
                            onClick={() => setEditingListing(item)}
                            data-testid={`cloud-graph-edit-listing-${item.uuid}`}
                          >
                            Edit Listing
                          </Button>
                          <Button
                            size="small"
                            variant="outlined"
                            disabled={publishingUuid === item.uuid}
                            startIcon={
                              isPub ? (
                                <PublicRoundedIcon sx={{ fontSize: 15 }} />
                              ) : (
                                <LockOutlinedIcon sx={{ fontSize: 15 }} />
                              )
                            }
                            onClick={() =>
                              void handleTogglePublished(item.uuid!, !isPub)
                            }
                            data-testid={`cloud-graph-publish-toggle-${item.uuid}`}
                            sx={{
                              color: isPub ? "#4ade80" : "#cbd5e1",
                              borderColor: isPub
                                ? "rgba(34, 197, 94, 0.45)"
                                : DECK_COLORS.borderStrong,
                            }}
                          >
                            {isPub ? "Published" : "Private"}
                          </Button>
                        </Box>
                      )}
                    </Box>
                  );
                })}
              </Box>
            ) : (
              <Typography variant="body2" color="text.secondary">
                No custom chains synced yet. Save a custom chain in the Patchbay and click Sync Now to back it up to your cloud account.
              </Typography>
            )}

            <Divider sx={{ borderColor: DECK_COLORS.border }} />

            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1.5,
              }}
            >
              <Box>
                <Typography variant="subtitle2" sx={{ color: "#f8fafc" }}>
                  Workspace Layout &amp; Controls Sync
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Mixer: {mixer.strips.length} strips · Controls:{" "}
                  {Object.keys(midi.mappings ?? {}).length +
                    Object.keys(midi.hotkeys ?? {}).length}{" "}
                  bindings
                  {dashboard.lastPrefsSyncAt
                    ? ` · Last layout sync ${new Date(
                        dashboard.lastPrefsSyncAt
                      ).toLocaleTimeString()}`
                    : ""}
                </Typography>
              </Box>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<CloudUploadRoundedIcon />}
                  disabled={dashboard.isSyncingPrefs}
                  onClick={() => void handlePushPrefs()}
                  data-testid="account-push-prefs-button"
                >
                  Push Layout
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<CloudDownloadRoundedIcon />}
                  disabled={dashboard.isSyncingPrefs}
                  onClick={() => void handlePullPrefs()}
                  data-testid="account-pull-prefs-button"
                >
                  Pull Layout
                </Button>
              </Box>
            </Box>
          </CardContent>
        </Card>
      )}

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
                flexDirection: "column",
                gap: 1.5,
                p: 2,
                borderRadius: "12px",
                backgroundColor: DECK_COLORS.panel,
                border: `1px solid ${DECK_COLORS.border}`,
              }}
            >
              <Box>
                <Typography variant="subtitle2" sx={{ color: "#f8fafc" }}>
                  Change Password
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Re-authenticate with your current password to set a new one directly in Ducks.
                </Typography>
              </Box>
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" },
                  gap: 1.5,
                }}
              >
                <TextField
                  label="Current Password"
                  type="password"
                  size="small"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  inputProps={{ "data-testid": "account-current-password" }}
                />
                <TextField
                  label="New Password"
                  type="password"
                  size="small"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  inputProps={{ "data-testid": "account-new-password" }}
                />
                <TextField
                  label="Confirm New Password"
                  type="password"
                  size="small"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  inputProps={{ "data-testid": "account-confirm-new-password" }}
                />
              </Box>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between", alignItems: "center" }}>
                <Button
                  size="small"
                  variant="text"
                  disabled={securityBusy}
                  onClick={() => void handleSendPasswordReset()}
                >
                  Or Send Password Reset Email
                </Button>
                <Button
                  variant="contained"
                  size="small"
                  disabled={
                    securityBusy ||
                    !currentPassword ||
                    !newPassword ||
                    !confirmNewPassword
                  }
                  onClick={() => void handleChangePassword()}
                  data-testid="account-change-password-button"
                >
                  Update Password
                </Button>
              </Box>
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
      {firebaseEnabled && (
        <Card
          data-testid="account-danger-zone-card"
          sx={{
            border: "1px solid rgba(244, 63, 94, 0.35)",
            backgroundColor: "rgba(244, 63, 94, 0.04)",
          }}
        >
          <CardContent
            sx={{
              p: 3,
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 2,
            }}
          >
            <Box>
              <Typography variant="h6" sx={{ color: "#fda4af" }}>
                Danger Zone
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Permanently delete your Ducks cloud account and profile data. Local audio chains on this PC will not be affected.
              </Typography>
            </Box>
            <Button
              variant="outlined"
              color="error"
              startIcon={<DeleteForeverRoundedIcon />}
              onClick={() => {
                setDeleteConfirmText("");
                setDeletePassword("");
                setDeleteError(null);
                setDeleteDialogOpen(true);
              }}
              data-testid="account-delete-button"
            >
              Delete Account
            </Button>
          </CardContent>
        </Card>
      )}
      {firebaseEnabled && editingListing && (
        <PublishChainDialog
          open={Boolean(editingListing)}
          initialName={editingListing.name || editingListing.graph?.id || ""}
          initialDescription={editingListing.description ?? ""}
          initialTags={editingListing.tags ?? []}
          initialPublished={Boolean(editingListing.published)}
          busy={publishingUuid === editingListing.uuid}
          onClose={() => setEditingListing(null)}
          onSubmit={handleSaveListing}
        />
      )}
      {firebaseEnabled && (
        <AvatarPickerDialog
          open={avatarDialogOpen}
          currentPhotoURL={currentPhotoURL}
          initials={initials}
          userEmail={claims.email ?? auth.email}
          onClose={() => setAvatarDialogOpen(false)}
          onSave={handleSaveAvatar}
        />
      )}
      {firebaseEnabled && (
        <Dialog
          open={deleteDialogOpen}
          onClose={deleteBusy ? undefined : () => setDeleteDialogOpen(false)}
          maxWidth="xs"
          fullWidth
          data-testid="account-delete-dialog"
          PaperProps={{
            sx: {
              backgroundColor: DECK_COLORS.panel,
              border: "1px solid rgba(244, 63, 94, 0.45)",
              borderRadius: "16px",
              backgroundImage: "none",
            },
          }}
        >
          <DialogTitle sx={{ color: "#fda4af", fontWeight: 700 }}>
            Delete Ducks Account
          </DialogTitle>
          <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <Typography variant="body2" color="text.secondary">
              This permanently removes your Firebase Auth account and backend profile. Type{" "}
              <Box component="span" sx={{ color: "#f8fafc", fontWeight: 700 }}>
                DELETE
              </Box>{" "}
              and enter your password to confirm.
            </Typography>
            <Divider sx={{ borderColor: DECK_COLORS.border }} />
            {deleteError && <Alert severity="error">{deleteError}</Alert>}
            <TextField
              label='Type "DELETE" to confirm'
              size="small"
              fullWidth
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              inputProps={{ "data-testid": "account-delete-confirm-input" }}
            />
            <TextField
              label="Current Password"
              type="password"
              size="small"
              fullWidth
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              inputProps={{ "data-testid": "account-delete-password-input" }}
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button
              disabled={deleteBusy}
              onClick={() => setDeleteDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="contained"
              color="error"
              disabled={
                deleteBusy ||
                deleteConfirmText.trim() !== "DELETE" ||
                !deletePassword
              }
              onClick={() => void handleConfirmDeleteAccount()}
              data-testid="account-delete-confirm-button"
            >
              {deleteBusy ? "Deleting..." : "Permanently Delete"}
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </Box>
  );
};

export default Account;
