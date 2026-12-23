import { jwtDecode } from "jwt-decode";
import { useEffect, type ReactElement } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { Navigate } from "react-router-dom";
import { isCloudAccountsEnabled } from "../config/features";
import { logoutUser } from "../reducers/auth";
import { selectAuth, selectSettings, useAppDispatch } from "../store/hooks";

interface DecodedToken {
  exp?: number;
}

export interface AuthRouteProps {
  redirectPath?: string;
  children: ReactElement;
}

const AuthRoute = ({ redirectPath = "/login", children }: AuthRouteProps) => {
  const auth = useSelector(selectAuth, shallowEqual);
  const settings = useSelector(selectSettings, shallowEqual);
  const dispatch = useAppDispatch();
  const cloudAccountsEnabled = isCloudAccountsEnabled();

  useEffect(() => {
    if (!cloudAccountsEnabled || !auth.token) {
      return;
    }

    let decoded: DecodedToken;
    try {
      decoded = jwtDecode<DecodedToken>(auth.token);
    } catch {
      dispatch(logoutUser());
      return;
    }

    if (typeof decoded.exp !== "number") {
      return;
    }

    const tokenExpMs = decoded.exp * 1000;
    const msUntilExpiry = tokenExpMs - Date.now();
    if (msUntilExpiry <= 0) {
      dispatch(logoutUser());
      return;
    }

    // Do not store plaintext passwords for silent re-login; log out cleanly
    // when the token nears expiration so the user can re-authenticate.
    const leadTimeMs = Number.isFinite(settings.auth.refreshBeforeTokenExpire)
      ? Math.max(0, settings.auth.refreshBeforeTokenExpire)
      : 60_000;
    const logoutInMs = Math.max(0, msUntilExpiry - leadTimeMs);

    const timer = window.setTimeout(() => {
      dispatch(logoutUser());
    }, logoutInMs);

    return () => window.clearTimeout(timer);
  }, [cloudAccountsEnabled, auth.token, settings.auth.refreshBeforeTokenExpire, dispatch]);

  if (!cloudAccountsEnabled) {
    return children;
  }

  if (!auth.isLoggedIn) {
    return <Navigate replace to={redirectPath} />;
  }

  return children;
};

export default AuthRoute;
