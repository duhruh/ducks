import Box from "@mui/material/Box";
import { styled } from "@mui/material/styles";
import { useCallback, useEffect, useRef, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import OnboardingWizard from "../components/OnboardingWizard";
import SideBar from "../components/SideBar";
import TopBar from "../components/TopBar";
import TrayPopover from "../components/TrayPopover";
import UpdateDialog from "../components/UpdateDialog";
import UpdateSplash from "../components/UpdateSplash";
import { isCloudAccountsEnabled } from "../config/features";
import { isBuiltinDucksPlugin } from "../data/builtinPlugins";
import { STARTER_PRESETS } from "../data/starterPresets";
import { continueOffline } from "../reducers/auth";
import {
  createAndEnable,
  fetchGraphs,
  setCurrentlyRunningGraph,
  updateSavedGraphNodeParameter,
  upsertSavedGraph,
} from "../reducers/dashboard";
import {
  setAudioDevice,
  toggleDucksIsRunning,
  toggleDucksIsStarted,
} from "../reducers/ducks";
import { listPlugins } from "../reducers/plugins";
import {
  addDucksLog,
  setConfigPath,
  setExePath,
  setOnboardingCompleted,
} from "../reducers/settings";
import { services } from "../store";
import {
  selectAuth,
  selectDashboard,
  selectDucks,
  selectMixer,
  selectSettings,
  useAppDispatch,
} from "../store/hooks";
import { DECK_COLORS } from "../theme";
import type { UpdateStatus } from "../types/ducksApi";
import Account from "./Account";
import AuthRoute from "./AuthRoute";
import Dashboard from "./Dashboard";
import GraphEditor from "./GraphEditor";
import LoginRegister from "./LoginRegister";
import Mixer from "./Mixer";
import PluginStore from "./PluginStore";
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

const INITIAL_UPDATE_STATUS: UpdateStatus = {
  phase: "idle",
  currentVersion: "0.1.0",
  message: "Ready",
};

const Root = () => {
  const auth = useSelector(selectAuth, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);
  const dashboard = useSelector(selectDashboard, shallowEqual);
  const mixer = useSelector(selectMixer, shallowEqual);
  const settings = useSelector(selectSettings, shallowEqual);
  const dispatch = useAppDispatch();
  const location = useLocation();
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>(INITIAL_UPDATE_STATUS);
  const [updateDialogOpen, setUpdateDialogOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const hasCheckedOnboardingRef = useRef(false);

  const isSplashRoute = location.pathname === "/splash";
  const isTrayRoute = location.pathname === "/tray";
  const isAuxiliaryWindow = isSplashRoute || isTrayRoute;
  const cloudAccountsEnabled = isCloudAccountsEnabled();
  const showShell = !cloudAccountsEnabled || auth.isLoggedIn;

  // Hold latest state in refs so processRunner & tray IPC listeners register once on mount.
  const settingsRef = useRef(settings);
  const ducksRef = useRef(ducks);
  const dashboardRef = useRef(dashboard);
  const mixerRef = useRef(mixer);

  useEffect(() => {
    settingsRef.current = settings;
    ducksRef.current = ducks;
    dashboardRef.current = dashboard;
    mixerRef.current = mixer;
  }, [settings, ducks, dashboard, mixer]);

  // Own audio engine lifecycle listeners globally so tray toggling works regardless of active route.
  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
    services.processRunner.onLogs((line) => {
      dispatch(addDucksLog(line));
    });
    services.processRunner.onStart(() => {
      dispatch(toggleDucksIsStarted(true));
    });
    services.processRunner.onStop(() => {
      dispatch(toggleDucksIsRunning(false));
      dispatch(toggleDucksIsStarted(false));
    });
    services.processRunner.onRunning(() => {
      dispatch(toggleDucksIsRunning(true));
      void (async () => {
        try {
          const latestSettings = settingsRef.current;
          const latestDucks = ducksRef.current;
          const latestDashboard = dashboardRef.current;

          await services.audio.initialize(latestSettings.ducks.endpoints.audio);
          void dispatch(listPlugins());
          const current = latestDucks.currentAudioDevice;
          if (
            (current.inputDeviceName || current.outputDeviceName || current.name) &&
            current.type
          ) {
            const inputName = current.inputDeviceName || current.name;
            const outputName = current.outputDeviceName || current.name;
            await services.audio.SetAudioDevice({
              input: { type: current.type, name: inputName },
              output: { type: current.type, name: outputName },
            });
            const res = await services.audio.CurrentAudioDevice();
            if (res.device) {
              dispatch(setAudioDevice(res.device));
            }
          } else {
            try {
              const res = await services.audio.CurrentAudioDevice();
              if (res?.device) {
                dispatch(setAudioDevice(res.device));
              }
            } catch {
              // Ignore when no audio device is selected yet.
            }
          }
          if (mixerRef.current.enabled) {
            const latestMixer = mixerRef.current;
            const neededIds = new Set(
              latestMixer.strips
                .map((s) => s.graphId)
                .filter((id) => Boolean(id))
            );
            for (const id of neededIds) {
              const g = latestDashboard.graphs.find((item) => item.id === id);
              if (g) {
                await services.audio.CreateGraph({ graph: g });
              }
            }
            await services.audio.SetMixerState({
              state: {
                enabled: true,
                strips: latestMixer.strips,
                buses: latestMixer.buses,
              },
            });
          } else if (latestDashboard.currentlyRunning) {
            const active = latestDashboard.graphs.find(
              (g) => g.id === latestDashboard.currentlyRunning
            );
            if (active) {
              await services.audio.CreateGraph({ graph: active });
              await services.audio.EnableGraph({ graph: { id: active.id } });
            }
          }
        } catch (err) {
          dispatch(addDucksLog(`Audio engine initialization error: ${String(err)}`));
        }
      })();
    });
  }, [dispatch, isAuxiliaryWindow]);

  // Keep the system tray popover and tooltip synced with live engine state.
  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
    const activeGraph = dashboard.graphs.find(
      (g) => g.id === dashboard.currentlyRunning
    );
    const activeBuiltins = (activeGraph?.nodes ?? []).filter((n) =>
      isBuiltinDucksPlugin(n.instance)
    );
    const isFxBypassed =
      activeBuiltins.length > 0 &&
      activeBuiltins.every((n) => {
        const bp = n.instance?.parameters?.find((p) => p.name === "Bypass");
        return (bp?.value ?? 0) >= 0.5;
      });
    const micStrip = mixer.strips[0];

    window.ducksApi?.tray?.syncState({
      isStarted: ducks.isStarted,
      isRunning: ducks.isRunning,
      deviceName:
        ducks.currentAudioDevice.inputDeviceName ||
        ducks.currentAudioDevice.name ||
        "",
      sampleRate: ducks.currentAudioDevice.sampleRate || 0,
      activeGraphId: dashboard.currentlyRunning || "",
      isMuted: Boolean(mixer.enabled && micStrip?.muted),
      isFxBypassed,
      mixerEnabled: mixer.enabled,
      peakDb: -100,
      presets: STARTER_PRESETS.slice(0, 4).map((p) => ({
        id: p.graph.id,
        name: p.name,
      })),
    });
  }, [
    isAuxiliaryWindow,
    ducks.isStarted,
    ducks.isRunning,
    ducks.currentAudioDevice.inputDeviceName,
    ducks.currentAudioDevice.name,
    ducks.currentAudioDevice.sampleRate,
    dashboard.currentlyRunning,
    dashboard.graphs,
    mixer.enabled,
    mixer.strips,
  ]);

  const handleToggleEngine = useCallback(() => {
    if (ducksRef.current.isStarted || ducksRef.current.isRunning) {
      services.processRunner.stop();
    } else {
      services.processRunner.setExecConfig(
        settingsRef.current.ducks.exe,
        settingsRef.current.ducks.configPath
      );
      services.processRunner.start();
    }
  }, []);

  const handleToggleBypassActive = useCallback(() => {
    const latestDashboard = dashboardRef.current;
    const latestDucks = ducksRef.current;
    const active = latestDashboard.graphs.find(
      (g) => g.id === latestDashboard.currentlyRunning
    );
    if (!active) return;
    const builtins = (active.nodes ?? []).filter((n) =>
      isBuiltinDucksPlugin(n.instance)
    );
    if (builtins.length === 0) return;
    const currentlyBypassed = builtins.every((n) => {
      const bp = n.instance?.parameters?.find((p) => p.name === "Bypass");
      return (bp?.value ?? 0) >= 0.5;
    });
    const nextVal = currentlyBypassed ? 0 : 1;
    for (const node of builtins) {
      dispatch(
        updateSavedGraphNodeParameter({
          graphId: active.id,
          nodeId: node.id,
          paramName: "Bypass",
          value: nextVal,
        })
      );
      if (latestDucks.isRunning) {
        void services.audio.SetPluginParameter({
          nodeId: `${active.id}.${node.id}`,
          parameter: { name: "Bypass", value: nextVal },
        });
      }
    }
  }, [dispatch]);

  const handleToggleMuteActive = useCallback(() => {
    const latestDucks = ducksRef.current;
    if (latestDucks.isRunning) {
      void services.audio.SetMasterGain(0);
    }
  }, []);

  const handleSelectPresetById = useCallback(
    (presetId: string) => {
      const preset = STARTER_PRESETS.find((p) => p.graph.id === presetId);
      if (!preset) return;
      dispatch(upsertSavedGraph(preset.graph));
      if (ducksRef.current.isRunning) {
        void dispatch(createAndEnable(preset.graph));
      } else {
        dispatch(setCurrentlyRunningGraph(preset.graph.id));
      }
    },
    [dispatch]
  );

  // Handle engine start/stop/mute/bypass/preset requests from the system tray.
  useEffect(() => {
    if (isAuxiliaryWindow || !window.ducksApi?.tray) {
      return;
    }
    const cleanups: Array<() => void> = [];
    if (window.ducksApi.tray.onToggleEngineRequest) {
      cleanups.push(
        window.ducksApi.tray.onToggleEngineRequest(handleToggleEngine)
      );
    }
    if (window.ducksApi.tray.onToggleMuteRequest) {
      cleanups.push(
        window.ducksApi.tray.onToggleMuteRequest(handleToggleMuteActive)
      );
    }
    if (window.ducksApi.tray.onToggleBypassRequest) {
      cleanups.push(
        window.ducksApi.tray.onToggleBypassRequest(handleToggleBypassActive)
      );
    }
    if (window.ducksApi.tray.onSelectPresetRequest) {
      cleanups.push(
        window.ducksApi.tray.onSelectPresetRequest(handleSelectPresetById)
      );
    }
    return () => {
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  }, [
    isAuxiliaryWindow,
    handleToggleEngine,
    handleToggleMuteActive,
    handleToggleBypassActive,
    handleSelectPresetById,
  ]);

  // Register global voice hotkeys via bundled uiohook addon.
  useEffect(() => {
    const kb = window.ducksApi?.keybinding;
    if (isAuxiliaryWindow || !kb) {
      return;
    }
    const hotkeys = settings.ducks.globalHotkeys;
    if (!hotkeys) return;

    const toCodes = (binding: { events?: Array<{ keyCode: number }> } | null) =>
      (binding?.events ?? []).map((e) => e.keyCode).filter((c) => c > 0);

    const muteCodes = toCodes(hotkeys.muteMic);
    const bypassCodes = toCodes(hotkeys.toggleBypass);
    const cycleCodes = toCodes(hotkeys.cyclePreset);

    if (muteCodes.length > 0 && hotkeys.muteMic) {
      kb.register(muteCodes, hotkeys.muteMic.events);
    }
    if (bypassCodes.length > 0 && hotkeys.toggleBypass) {
      kb.register(bypassCodes, hotkeys.toggleBypass.events);
    }
    if (cycleCodes.length > 0 && hotkeys.cyclePreset) {
      kb.register(cycleCodes, hotkeys.cyclePreset.events);
    }

    const unsubscribe = kb.onEvent((payload) => {
      const pressed = payload.webEvents?.map((e) => e.keyCode).join(",");
      if (muteCodes.length > 0 && pressed === muteCodes.join(",")) {
        handleToggleMuteActive();
      } else if (bypassCodes.length > 0 && pressed === bypassCodes.join(",")) {
        handleToggleBypassActive();
      } else if (cycleCodes.length > 0 && pressed === cycleCodes.join(",")) {
        const idx = STARTER_PRESETS.findIndex(
          (p) => p.graph.id === dashboardRef.current.currentlyRunning
        );
        const next = STARTER_PRESETS[(idx + 1) % STARTER_PRESETS.length];
        if (next) {
          handleSelectPresetById(next.graph.id);
        }
      }
    });

    return () => {
      unsubscribe();
      if (muteCodes.length > 0) kb.unregister(muteCodes);
      if (bypassCodes.length > 0) kb.unregister(bypassCodes);
      if (cycleCodes.length > 0) kb.unregister(cycleCodes);
    };
  }, [
    isAuxiliaryWindow,
    settings.ducks.globalHotkeys,
    handleToggleMuteActive,
    handleToggleBypassActive,
    handleSelectPresetById,
  ]);

  // Auto-open the onboarding wizard once on first launch in Electron.
  useEffect(() => {
    if (hasCheckedOnboardingRef.current || isAuxiliaryWindow) {
      return;
    }
    hasCheckedOnboardingRef.current = true;
    if (
      Boolean(window.ducksApi) &&
      !settings.ducks.onboardingCompleted &&
      dashboard.graphs.length === 0
    ) {
      setOnboardingOpen(true);
    }
  }, [
    isAuxiliaryWindow,
    settings.ducks.onboardingCompleted,
    dashboard.graphs.length,
  ]);

  // When cloud accounts are disabled (production local-first builds), always run in local offline mode.
  useEffect(() => {
    if (
      !isAuxiliaryWindow &&
      !cloudAccountsEnabled &&
      (!auth.isLoggedIn || !auth.isOffline || auth.isDemo || auth.token !== "")
    ) {
      dispatch(continueOffline());
    }
  }, [
    isAuxiliaryWindow,
    cloudAccountsEnabled,
    auth.isLoggedIn,
    auth.isOffline,
    auth.isDemo,
    auth.token,
    dispatch,
  ]);

  // Pre-fill the freshly built audio engine path and config when launched via `bazel run //:dev`.
  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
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
    if (
      settings.ducks.autoStartEngine !== false &&
      window.ducksApi?.process &&
      !window.ducksApi.process.isRunning()
    ) {
      services.processRunner.start();
    }
    // Intentionally run once on mount so user edits in Settings are not overwritten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch]);

  // Auto-connect to an already-running external audio engine if one is listening.
  useEffect(() => {
    if (isAuxiliaryWindow || !window.ducksApi || ducks.isRunning) {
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
  }, [dispatch, ducks.isRunning, isAuxiliaryWindow, settings.ducks.endpoints.audio]);

  const handleCheckForUpdates = useCallback(async (isManual = false) => {
    const updater = window.ducksApi?.updater;
    if (!updater) {
      if (isManual) {
        setUpdateStatus((prev) => ({
          ...prev,
          phase: "up-to-date",
          message: "Running in web/unmanaged mode",
          isManagedInstall: false,
        }));
        setUpdateDialogOpen(true);
      }
      return;
    }

    if (isManual) {
      setUpdateDialogOpen(true);
    }

    try {
      const result = await updater.check();
      if (result.status) {
        setUpdateStatus(result.status);
      }
      if (isManual && (result.updateAvailable || result.error)) {
        setUpdateDialogOpen(true);
      }
    } catch (err) {
      setUpdateStatus((prev) => ({
        ...prev,
        phase: "error",
        error: err instanceof Error ? err.message : String(err),
        message: "Could not check for updates",
      }));
    }
  }, []);

  const handleDownloadUpdate = useCallback(async () => {
    const updater = window.ducksApi?.updater;
    if (!updater) {
      return;
    }
    try {
      const result = await updater.download();
      if (result) {
        setUpdateStatus(result);
      }
    } catch (err) {
      setUpdateStatus((prev) => ({
        ...prev,
        phase: "error",
        error: err instanceof Error ? err.message : String(err),
        message: "Download failed — please try again later",
      }));
    }
  }, []);

  const handleApplyUpdate = useCallback(async () => {
    const updater = window.ducksApi?.updater;
    if (!updater) {
      return;
    }
    try {
      await updater.apply();
    } catch (err) {
      setUpdateStatus((prev) => ({
        ...prev,
        phase: "error",
        error: err instanceof Error ? err.message : String(err),
        message: "Failed to apply update",
      }));
    }
  }, []);

  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
    const updater = window.ducksApi?.updater;
    if (!updater) {
      return;
    }

    let mounted = true;

    updater
      .getVersion()
      .then((v) => {
        if (mounted && v) {
          setUpdateStatus((prev) => ({ ...prev, currentVersion: v }));
        }
      })
      .catch(() => {});

    updater
      .getStatus()
      .then((status) => {
        if (mounted && status) {
          setUpdateStatus(status);
        }
      })
      .catch(() => {});

    const unsubscribeStatus = updater.onStatus((status) => {
      if (mounted && status) {
        setUpdateStatus(status);
      }
    });

    const unsubscribeProgress = updater.onProgress(({ progress }) => {
      if (mounted && typeof progress === "number") {
        setUpdateStatus((prev) => ({ ...prev, progress }));
      }
    });

    void handleCheckForUpdates(false);
    const interval = window.setInterval(() => {
      void handleCheckForUpdates(false);
    }, 60 * 60 * 1000);

    return () => {
      mounted = false;
      window.clearInterval(interval);
      unsubscribeStatus();
      unsubscribeProgress();
    };
  }, [handleCheckForUpdates, isAuxiliaryWindow]);

  if (isSplashRoute) {
    return <UpdateSplash />;
  }

  if (isTrayRoute) {
    return <TrayPopover />;
  }

  return (
    <StyledRoot>
      <TopBar
        updateStatus={updateStatus}
        onOpenUpdateDialog={() => setUpdateDialogOpen(true)}
        onToggleEngine={window.ducksApi?.process ? handleToggleEngine : undefined}
      />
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
              width: "78px",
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
                    <Dashboard onOpenSetupWizard={() => setOnboardingOpen(true)} />
                  </AuthRoute>
                }
              />
              <Route
                path="/mixer"
                element={
                  <AuthRoute>
                    <Mixer />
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
                path="/plugins"
                element={
                  <AuthRoute>
                    <PluginStore />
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
                    <Settings
                      updateStatus={updateStatus}
                      onCheckForUpdates={() => void handleCheckForUpdates(true)}
                      onOpenUpdateDialog={() => setUpdateDialogOpen(true)}
                      onOpenSetupWizard={() => setOnboardingOpen(true)}
                    />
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
              <Route path="/splash" element={<UpdateSplash />} />
              <Route path="/tray" element={<TrayPopover />} />
              <Route path="*" element={<Navigate replace to="/dashboard" />} />
            </Routes>
          </Box>
        </Box>
      </Box>

      <UpdateDialog
        open={updateDialogOpen}
        status={updateStatus}
        onClose={() => setUpdateDialogOpen(false)}
        onDownload={() => void handleDownloadUpdate()}
        onApply={() => void handleApplyUpdate()}
        onCheckAgain={() => void handleCheckForUpdates(true)}
      />

      {!isAuxiliaryWindow && (
        <OnboardingWizard
          open={onboardingOpen}
          onClose={() => {
            dispatch(setOnboardingCompleted(true));
            setOnboardingOpen(false);
          }}
        />
      )}
    </StyledRoot>
  );
};

export default Root;
