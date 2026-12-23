import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Container,
  Grid,
  TextField,
  Typography,
} from "@mui/material";
import { jwtDecode } from "jwt-decode";
import { useEffect, useMemo, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { logoutUser } from "../reducers/auth";
import { selectAuth, useAppDispatch } from "../store/hooks";

interface AccountTokenClaims {
  email?: string;
  username?: string;
  exp?: number;
}

interface TimeLeft {
  hours: number;
  minutes: number;
  seconds: number;
}

const padDigit = (digit: number): string =>
  digit < 10 ? `0${digit}` : String(digit);

const calculateTimeLeft = (expSeconds?: number): TimeLeft => {
  if (!expSeconds) {
    return { hours: 0, minutes: 0, seconds: 0 };
  }
  const difference = expSeconds * 1000 - Date.now();
  if (difference <= 0) {
    return { hours: 0, minutes: 0, seconds: 0 };
  }
  return {
    hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
    minutes: Math.floor((difference / 1000 / 60) % 60),
    seconds: Math.floor((difference / 1000) % 60),
  };
};

const Account = () => {
  const auth = useSelector(selectAuth, shallowEqual);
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
    calculateTimeLeft(claims.exp)
  );

  useEffect(() => {
    setTimeLeft(calculateTimeLeft(claims.exp));
    if (!claims.exp) {
      return;
    }
    const interval = window.setInterval(() => {
      setTimeLeft(calculateTimeLeft(claims.exp));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [claims.exp]);

  const expiresFormatted = `${padDigit(timeLeft.hours)}h:${padDigit(
    timeLeft.minutes
  )}m:${padDigit(timeLeft.seconds)}s`;

  if (auth.isOffline) {
    return (
      <Container sx={{ flexGrow: 1, pt: 2 }} data-testid="account-settings-page">
        <Card elevation={0}>
          <CardContent>
            <Typography variant="h4">Account Settings</Typography>
          </CardContent>
        </Card>
        <Container>
          <Alert
            severity="info"
            action={
              <Button
                color="inherit"
                size="small"
                onClick={() => dispatch(logoutUser())}
              >
                Sign In
              </Button>
            }
          >
            You are currently using Ducks in Local / Offline Mode.
          </Alert>
        </Container>
      </Container>
    );
  }

  return (
    <Container sx={{ flexGrow: 1, pt: 2 }} data-testid="account-settings-page">
      <Card elevation={0}>
        <CardContent>
          <Typography variant="h4">Account Settings</Typography>
        </CardContent>
      </Card>
      <Container>
        <Grid container spacing={2} columns={12} sx={{ mt: 0, alignItems: "center" }}>
          <Grid item xs={12} sm={3}>
            <Typography>Email</Typography>
          </Grid>
          <Grid item xs={12} sm={9}>
            <TextField
              fullWidth
              value={claims.email ?? auth.email ?? ""}
              disabled
            />
          </Grid>
          <Grid item xs={12} sm={3}>
            <Typography>Username</Typography>
          </Grid>
          <Grid item xs={12} sm={9}>
            <TextField
              fullWidth
              value={claims.username ?? auth.user.username ?? ""}
              disabled
            />
          </Grid>
          <Grid item xs={12} sm={3}>
            <Typography>Session Expires</Typography>
          </Grid>
          <Grid item xs={12} sm={9}>
            <TextField
              fullWidth
              value={expiresFormatted}
              disabled
              data-testid="expires-in"
            />
          </Grid>
        </Grid>
        <Box sx={{ mt: 3 }}>
          <Button variant="outlined" onClick={() => dispatch(logoutUser())}>
            Sign Out
          </Button>
        </Box>
      </Container>
    </Container>
  );
};

export default Account;
