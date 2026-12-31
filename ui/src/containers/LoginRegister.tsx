import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import EqualizerRoundedIcon from "@mui/icons-material/EqualizerRounded";
import HubRoundedIcon from "@mui/icons-material/HubRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Container,
  Divider,
  TextField,
  Typography,
} from "@mui/material";
import { styled } from "@mui/material/styles";
import { useState, type FormEvent } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { Navigate, useNavigate } from "react-router-dom";
import DuckSvg from "../components/ducksStroke.svg?react";
import { isFirebaseAuthEnabled } from "../config/firebase";
import {
  clearAuthError,
  clearMfaChallenge,
  completeMfaLogin,
  continueOffline,
  enterDemoMode,
  loginUser,
  registerUser,
  sendPasswordReset,
} from "../reducers/auth";
import { clearPendingMfaResolver } from "../services/FirebaseAuthService";
import { selectAuth, useAppDispatch } from "../store/hooks";
import { DECK_COLORS } from "../theme";

const StyledLoginRegister = styled(Box)({
  height: "100%",
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  padding: "24px",
  backgroundColor: DECK_COLORS.shell,
  backgroundImage:
    "radial-gradient(circle at 22% 28%, rgba(41, 121, 255, 0.22), transparent 44%), radial-gradient(circle at 80% 78%, rgba(255, 212, 59, 0.14), transparent 42%)",
});

const LoginRegisterCard = styled(Card)({
  padding: 0,
  display: "flex",
  flexDirection: "row",
  overflow: "hidden",
  borderRadius: "20px",
  backgroundColor: "#141f35",
  border: "1px solid rgba(148, 163, 184, 0.16)",
  boxShadow: "0 24px 64px rgba(0, 0, 0, 0.55)",
});

const StyledHeroLogo = styled(DuckSvg)({
  overflow: "visible",
  height: "76px",
  width: "76px",
  filter: "drop-shadow(0 0 14px rgba(255, 212, 59, 0.72))",
  ".duck": {
    stroke: DECK_COLORS.yellowLight,
  },
  ".duck-body,.duck-wing": {
    strokeWidth: "28px",
  },
  ".duck-eye": {
    fill: DECK_COLORS.yellowLight,
    strokeWidth: "0",
  },
});

async function digestPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const buffer = await crypto.subtle.digest("SHA-512", data);
  const uint8 = new Uint8Array(buffer);
  return Array.from(uint8)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const LoginRegister = () => {
  const [isRegister, setIsRegister] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const firebaseEnabled = isFirebaseAuthEnabled();
  const auth = useSelector(selectAuth, shallowEqual);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

    if (auth.mfaRequired) {
      const code = String(formData.get("mfaCode") ?? "").trim();
      const hintUid = auth.mfaHints?.[0]?.uid;
      await dispatch(completeMfaLogin({ code, hintUid }));
      return;
    }

    const email = String(formData.get("email") ?? "").trim();

    if (isForgotPassword) {
      await dispatch(sendPasswordReset(email));
      return;
    }

    const username = String(formData.get("username") ?? "").trim();
    const rawPassword = String(formData.get("password") ?? "");
    const password = firebaseEnabled
      ? rawPassword
      : await digestPassword(rawPassword);

    if (isRegister) {
      await dispatch(registerUser({ email, username, password }));
    } else {
      await dispatch(loginUser({ email, password }));
    }
  };

  const toggleForm = () => {
    dispatch(clearAuthError());
    setIsForgotPassword(false);
    setIsRegister((prev) => !prev);
  };

  const toggleForgotPassword = () => {
    dispatch(clearAuthError());
    setIsForgotPassword((prev) => !prev);
  };

  const handleCancelMfa = () => {
    clearPendingMfaResolver();
    dispatch(clearMfaChallenge());
  };

  const handleEnterDemo = () => {
    dispatch(enterDemoMode());
    navigate("/dashboard");
  };

  if (auth.isLoggedIn) {
    return <Navigate replace to="/dashboard" />;
  }

  return (
    <StyledLoginRegister data-testid="login-register">
      <Container component="main" maxWidth="md" sx={{ px: 0 }}>
        <LoginRegisterCard elevation={0}>
          <Box
            sx={{
              flex: 1,
              display: { xs: "none", sm: "flex" },
              flexDirection: "column",
              justifyContent: "space-between",
              p: 5,
              background:
                "linear-gradient(155deg, rgba(41, 121, 255, 0.16) 0%, rgba(12, 19, 34, 0.9) 62%, rgba(255, 212, 59, 0.08) 100%)",
              borderRight: "1px solid rgba(148, 163, 184, 0.14)",
            }}
          >
            <Box>
              <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 3 }}>
                <StyledHeroLogo />
                <Box>
                  <Typography
                    variant="h3"
                    sx={{
                      color: "#f8fafc",
                      letterSpacing: "0.08em",
                      lineHeight: 1,
                      fontSize: "2.1rem",
                    }}
                  >
                    DUCKS
                  </Typography>
                  <Typography
                    className="font-mono"
                    sx={{
                      fontSize: "0.68rem",
                      letterSpacing: "0.18em",
                      color: DECK_COLORS.yellow,
                      mt: 0.75,
                    }}
                  >
                    AUDIO CONSOLE DECK
                  </Typography>
                </Box>
              </Box>
              <Typography
                variant="body1"
                sx={{ color: "#cbd5e1", lineHeight: 1.6, maxWidth: "300px" }}
              >
                Host VST3 plugins, route modular audio graphs, monitor
                real-time LED spectrum levels, and trigger live soundboards.
              </Typography>
            </Box>

            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 4 }}>
              <Chip
                size="small"
                icon={<TuneRoundedIcon sx={{ fontSize: "15px !important" }} />}
                label="VST3 Host"
                sx={{
                  backgroundColor: "rgba(41, 121, 255, 0.14)",
                  color: "#bfdbfe",
                  border: "1px solid rgba(96, 165, 250, 0.25)",
                }}
              />
              <Chip
                size="small"
                icon={<HubRoundedIcon sx={{ fontSize: "15px !important" }} />}
                label="Node Routing"
                sx={{
                  backgroundColor: "rgba(148, 163, 184, 0.12)",
                  color: "#cbd5e1",
                  border: "1px solid rgba(148, 163, 184, 0.22)",
                }}
              />
              <Chip
                size="small"
                icon={<EqualizerRoundedIcon sx={{ fontSize: "15px !important" }} />}
                label="LED Spectrum"
                sx={{
                  backgroundColor: "rgba(255, 212, 59, 0.12)",
                  color: DECK_COLORS.yellowLight,
                  border: "1px solid rgba(255, 212, 59, 0.28)",
                }}
              />
            </Box>
          </Box>

          <Box sx={{ flex: 1, p: { xs: 3.5, sm: 5 } }}>
            <Box
              component="form"
              onSubmit={handleSubmit}
              data-testid="login-register-form"
            >
              <Typography
                variant="h5"
                data-testid="login-register-text"
                sx={{ color: "#f8fafc", mb: 0.5 }}
              >
                {auth.mfaRequired
                  ? "Two-Factor Verification"
                  : isForgotPassword
                  ? "Reset Password"
                  : isRegister
                  ? "Register"
                  : "Login"}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                {auth.mfaRequired
                  ? "Enter the 6-digit code from your authenticator app."
                  : isForgotPassword
                  ? "Enter your email and we'll send you a password reset link."
                  : isRegister
                  ? "Create an account to sync and share audio chains."
                  : "Sign in to access shared graphs and cloud presets."}
              </Typography>
              {auth.error && (
                <Alert severity="error" sx={{ my: 1.5 }}>
                  {auth.error}
                </Alert>
              )}
              {auth.passwordResetSent && (
                <Alert severity="success" sx={{ my: 1.5 }}>
                  Password reset email sent. Check your inbox.
                </Alert>
              )}
              {auth.mfaRequired ? (
                <TextField
                  label="Authenticator Code"
                  name="mfaCode"
                  required
                  fullWidth
                  autoFocus
                  size="small"
                  margin="normal"
                  inputProps={{
                    "data-testid": "mfa-code-textbox",
                    inputMode: "numeric",
                    maxLength: 6,
                    autoComplete: "one-time-code",
                  }}
                />
              ) : (
                <>
                  <TextField
                    label="Email"
                    autoComplete="email"
                    name="email"
                    required
                    fullWidth
                    autoFocus
                    size="small"
                    margin="normal"
                    inputProps={{ "data-testid": "email-textbox" }}
                  />
                  {!isForgotPassword && isRegister && (
                    <TextField
                      label="Username"
                      required
                      fullWidth
                      size="small"
                      name="username"
                      margin="normal"
                      inputProps={{ "data-testid": "username-textbox" }}
                    />
                  )}
                  {!isForgotPassword && (
                    <TextField
                      label="Password"
                      required
                      fullWidth
                      size="small"
                      name="password"
                      type="password"
                      autoComplete={isRegister ? "new-password" : "current-password"}
                      margin="normal"
                      inputProps={{ "data-testid": "password-textbox" }}
                    />
                  )}
                </>
              )}

              <Button
                type="submit"
                fullWidth
                variant="contained"
                size="large"
                disabled={auth.isUpdating}
                data-testid="login-register-button"
                sx={{ mt: 2, mb: 1 }}
              >
                {auth.mfaRequired
                  ? "Verify Code"
                  : isForgotPassword
                  ? "Send Reset Email"
                  : isRegister
                  ? "Register"
                  : "Login"}
              </Button>
            </Box>

            <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 0.5 }}>
              {auth.mfaRequired ? (
                <Button
                  type="button"
                  onClick={handleCancelMfa}
                  size="small"
                  sx={{ color: DECK_COLORS.blueLight }}
                  data-testid="mfa-cancel-button"
                >
                  Back to Login
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    onClick={isForgotPassword ? toggleForgotPassword : toggleForm}
                    size="small"
                    sx={{ color: DECK_COLORS.blueLight }}
                    data-testid="login-register-switch-button"
                  >
                    {isForgotPassword
                      ? "Back to Login"
                      : isRegister
                      ? "Have an account? Login."
                      : "Don't have an account? Register."}
                  </Button>
                  {firebaseEnabled && !isRegister && !isForgotPassword && (
                    <Button
                      type="button"
                      onClick={toggleForgotPassword}
                      size="small"
                      sx={{ color: DECK_COLORS.blueLight }}
                      data-testid="forgot-password-button"
                    >
                      Forgot password?
                    </Button>
                  )}
                </>
              )}
            </Box>

            <Divider sx={{ my: 2 }}>
              <Typography variant="caption" color="text.secondary">
                or try instantly
              </Typography>
            </Divider>

            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
              <Button
                type="button"
                fullWidth
                variant="contained"
                color="secondary"
                startIcon={<AutoAwesomeRoundedIcon />}
                onClick={handleEnterDemo}
                data-testid="demo-account-button"
                sx={{
                  color: DECK_COLORS.shell,
                  fontWeight: 700,
                  boxShadow: "0 4px 16px rgba(255, 212, 59, 0.25)",
                  "&:hover": {
                    backgroundColor: DECK_COLORS.yellowLight,
                    boxShadow: "0 6px 22px rgba(255, 212, 59, 0.36)",
                  },
                }}
              >
                Explore Demo Account (Sample Data)
              </Button>
              <Button
                type="button"
                fullWidth
                variant="outlined"
                onClick={() => dispatch(continueOffline())}
                data-testid="continue-offline-button"
              >
                Continue Offline (Local Mode)
              </Button>
            </Box>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: "block", mt: 1.25, textAlign: "center" }}
            >
              No account needed to explore plugins, graphs, and the LED deck.
            </Typography>
          </Box>
        </LoginRegisterCard>
      </Container>
    </StyledLoginRegister>
  );
};

export default LoginRegister;
