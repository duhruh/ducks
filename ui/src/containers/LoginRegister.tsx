import {
  Alert,
  Box,
  Button,
  Card,
  Container,
  Divider,
  TextField,
  Typography,
} from "@mui/material";
import { styled } from "@mui/material/styles";
import { useState, type FormEvent } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { Navigate } from "react-router-dom";
import {
  clearAuthError,
  continueOffline,
  loginUser,
  registerUser,
} from "../reducers/auth";
import { selectAuth, useAppDispatch } from "../store/hooks";

const StyledLoginRegister = styled(Box)(({ theme }) => ({
  height: "100%",
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  background: theme.palette.primary.main,
}));

const LoginRegisterCard = styled(Card)({
  padding: "50px",
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
  gap: "32px",
});

const SideBySideBox = styled(Box)({
  flex: 1,
});

const LoginRegisterButton = styled(Button)(({ theme }) => ({
  marginTop: theme.spacing(2),
  marginBottom: theme.spacing(1),
}));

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
  const auth = useSelector(selectAuth, shallowEqual);
  const dispatch = useAppDispatch();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim();
    const username = String(formData.get("username") ?? "").trim();
    const rawPassword = String(formData.get("password") ?? "");
    const password = await digestPassword(rawPassword);

    if (isRegister) {
      await dispatch(registerUser({ email, username, password }));
    } else {
      await dispatch(loginUser({ email, password }));
    }
  };

  const toggleForm = () => {
    dispatch(clearAuthError());
    setIsRegister((prev) => !prev);
  };

  if (auth.isLoggedIn) {
    return <Navigate replace to="/dashboard" />;
  }

  return (
    <StyledLoginRegister data-testid="login-register">
      <Container component="main" maxWidth="md">
        <LoginRegisterCard elevation={5}>
          <SideBySideBox>
            <Typography variant="h3" color="primary">
              ducks
            </Typography>
            <Typography variant="body1">
              Audio plugin hosting, routing, and soundboard.
            </Typography>
          </SideBySideBox>
          <SideBySideBox>
            <Box
              component="form"
              onSubmit={handleSubmit}
              data-testid="login-register-form"
            >
              <Typography variant="h5" data-testid="login-register-text">
                {isRegister ? "Register" : "Login"}
              </Typography>
              {auth.error && (
                <Alert severity="error" sx={{ mt: 2 }}>
                  {auth.error}
                </Alert>
              )}
              <TextField
                label="Email"
                autoComplete="email"
                name="email"
                required
                fullWidth
                autoFocus
                margin="normal"
                inputProps={{ "data-testid": "email-textbox" }}
              />
              {isRegister && (
                <TextField
                  label="Username"
                  required
                  fullWidth
                  name="username"
                  margin="normal"
                  inputProps={{ "data-testid": "username-textbox" }}
                />
              )}
              <TextField
                label="Password"
                required
                fullWidth
                name="password"
                type="password"
                autoComplete={isRegister ? "new-password" : "current-password"}
                margin="normal"
                inputProps={{ "data-testid": "password-textbox" }}
              />

              <LoginRegisterButton
                type="submit"
                fullWidth
                variant="contained"
                disabled={auth.isUpdating}
                data-testid="login-register-button"
              >
                {isRegister ? "Register" : "Login"}
              </LoginRegisterButton>
            </Box>
            <Button
              type="button"
              onClick={toggleForm}
              size="small"
              data-testid="login-register-switch-button"
            >
              {isRegister
                ? "Have an account? Login."
                : "Don't have an account? Register."}
            </Button>
            <Divider sx={{ my: 2 }}>
              <Typography variant="caption" color="text.secondary">
                or
              </Typography>
            </Divider>
            <Button
              type="button"
              fullWidth
              variant="outlined"
              onClick={() => dispatch(continueOffline())}
              data-testid="continue-offline-button"
            >
              Continue Offline (Local Mode)
            </Button>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: "block", mt: 1, textAlign: "center" }}
            >
              Plugin hosting, graph editing, and the soundboard work locally
              without an account.
            </Typography>
          </SideBySideBox>
        </LoginRegisterCard>
      </Container>
    </StyledLoginRegister>
  );
};

export default LoginRegister;
