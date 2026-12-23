import Box from "@mui/material/Box";
import { styled } from "@mui/material/styles";
import { useEffect } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { Navigate, Route, Routes } from "react-router-dom";
import SideBar from "../components/SideBar";
import TopBar from "../components/TopBar";
import { isCloudAccountsEnabled } from "../config/features";
import { continueOffline } from "../reducers/auth";
import { fetchGraphs } from "../reducers/dashboard";
import {
  setAudioDevice,
  toggleDucksIsRunning,
  toggleDucksIsStarted,
} from "../reducers/ducks";
import { listPlugins } from "../reducers/plugins";
import { setConfigPath, setExePath } from "../reducers/settings";
import { services } from "../store";
import {
  selectAuth,
  selectDucks,
  selectSettings,
  useAppDispatch,
} from "../store/hooks";
import { DECK_COLORS } from "../theme";
import Account from "./Account";
import AuthRoute from "./AuthRoute";
import Dashboard from "./Dashboard";
import GraphEditor from "./GraphEditor";
import LoginRegister from "./LoginRegister";
import Search from "./Search";
import Settings from "./Settings";
import Soundboard from "./Soundboard";

const StyledRoot = styled(Box)({
  height: "100%",
  display: "flex",
  flexDirection: "column",
  backgroundColor: DECK_COLORS.shell,
  overflow: "hidden",
});

const Root = () => {
  const auth = useSelector(selectAuth, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);
  const settings = useSelector(selectSettings, shallowEqual);
  const dispatch = useAppDispatch();
  const cloudAccountsEnabled = isCloudAccountsEnabled();
  const showShell = !cloudAccountsEnabled || auth.isLoggedIn;

  // When cloud accounts are disabled (production local-first builds), always run in local offline mode.
  useEffect(() => {
    if (
      !cloudAccountsEnabled &&
      (!auth.isLoggedIn || !auth.isOffline || auth.isDemo || auth.token !== "")
    ) {
      dispatch(continueOffline());
    }
  }, [
    cloudAccountsEnabled,
    auth.isLoggedIn,
    auth.isOffline,
    auth.isDemo,
    auth.token,
    dispatch,
  ]);

  // Pre-fill the freshly built audio engine path and config when launched via `bazel run //:dev`.
  useEffect(() => {
    const getDefaults = window.ducksApi?.process?.getDefaults;
    if (typeof getDefaults !== "function") {
      return;
    }
    const { exe, configPath } = getDefaults();
    if (exe) {
      dispatch(setExePath(exe));
    }
    if (configPath) {
      dispatch(setConfigPath(configPath));
    }
    if (exe || configPath) {
      services.processRunner.setExecConfig(
        exe || settings.ducks.exe,
        configPath || settings.ducks.configPath
      );
    }
    // Intentionally run once on mount so user edits in Settings are not overwritten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch]);

  // Auto-connect to an already-running external audio engine if one is listening.
  useEffect(() => {
    if (!window.ducksApi || ducks.isRunning) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        await services.audio.initialize(settings.ducks.endpoints.audio);
        const res = await services.audio.CurrentAudioDevice();
        if (cancelled) {
          return;
        }
        dispatch(toggleDucksIsStarted(true));
        dispatch(toggleDucksIsRunning(true));
        if (res?.device) {
          dispatch(setAudioDevice(res.device));
        }
        void dispatch(fetchGraphs());
        void dispatch(listPlugins());
      } catch {
        // Ignore when no external audio engine is listening yet.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dispatch, ducks.isRunning, settings.ducks.endpoints.audio]);

  return (
    <StyledRoot>
      <TopBar />
      <Box
        sx={{
          display: "flex",
          flexDirection: "row",
          flexGrow: 1,
          minHeight: 0,
          backgroundColor: DECK_COLORS.shell,
        }}
      >
        {showShell && (
          <Box
            sx={{
              width: "68px",
              flexShrink: 0,
              backgroundColor: DECK_COLORS.shell,
              display: "flex",
              flexDirection: "column",
            }}
          >
            <SideBar
              isRunning={ducks.isRunning}
              isDemo={cloudAccountsEnabled && auth.isDemo}
              cloudAccountsEnabled={cloudAccountsEnabled}
            />
          </Box>
        )}
        <Box
          sx={{
            flexGrow: 1,
            minWidth: 0,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            backgroundColor: DECK_COLORS.canvas,
            borderTopLeftRadius: showShell ? "16px" : 0,
            borderTop: showShell
              ? "1px solid rgba(148, 163, 184, 0.18)"
              : "none",
            borderLeft: showShell
              ? "1px solid rgba(148, 163, 184, 0.18)"
              : "none",
            overflow: "hidden",
          }}
        >
          <Box
            sx={{
              flexGrow: 1,
              minHeight: 0,
              overflow: "auto",
            }}
          >
            <Routes>
              <Route path="/" element={<Navigate replace to="/dashboard" />} />
              <Route
                path="/dashboard"
                element={
                  <AuthRoute>
                    <Dashboard />
                  </AuthRoute>
                }
              />
              <Route
                path="/graph"
                element={
                  <AuthRoute>
                    <GraphEditor />
                  </AuthRoute>
                }
              />
              <Route
                path="/soundboard"
                element={
                  <AuthRoute>
                    <Soundboard />
                  </AuthRoute>
                }
              />
              <Route
                path="/search"
                element={
                  cloudAccountsEnabled ? (
                    <AuthRoute>
                      <Search />
                    </AuthRoute>
                  ) : (
                    <Navigate replace to="/dashboard" />
                  )
                }
              />
              <Route
                path="/settings/*"
                element={
                  <AuthRoute>
                    <Settings />
                  </AuthRoute>
                }
              />
              <Route
                path="/account"
                element={
                  cloudAccountsEnabled ? (
                    <AuthRoute>
                      <Account />
                    </AuthRoute>
                  ) : (
                    <Navigate replace to="/dashboard" />
                  )
                }
              />
              <Route
                path="/login"
                element={
                  cloudAccountsEnabled ? (
                    <LoginRegister />
                  ) : (
                    <Navigate replace to="/dashboard" />
                  )
                }
              />
              <Route path="*" element={<Navigate replace to="/dashboard" />} />
            </Routes>
          </Box>
        </Box>
      </Box>
    </StyledRoot>
  );
};

export default Root;
