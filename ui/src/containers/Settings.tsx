import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import { styled } from "@mui/material/styles";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import { useEffect } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import AudioSettings from "../components/AudioSettings";
import DuckSettings from "../components/DuckSettings";
import { logoutUser } from "../reducers/auth";
import {
  setAudioDevice,
  setAudioDevices,
  toggleDucksIsRunning,
  toggleDucksIsStarted,
} from "../reducers/ducks";
import {
  addDucksLog,
  clearDucksLogs,
  setAudioEndpoint,
  setAuthEndpoint,
  setConfigPath,
  setExePath,
  setGraphEndpoint,
} from "../reducers/settings";
import { services } from "../store";
import {
  selectDashboard,
  selectDucks,
  selectSettings,
  useAppDispatch,
} from "../store/hooks";
import type { AudioDevice } from "../types/models";

const StyleContainer = styled(Container)({
  height: "100%",
  paddingTop: "20px",
  paddingBottom: "20px",
});

const StyleBox = styled(Box)({
  flexGrow: 1,
  display: "flex",
  height: "100%",
});

const StyleTabs = styled(Tabs)(({ theme }) => ({
  borderRight: `1px solid ${theme.palette.divider}`,
  minWidth: "120px",
}));

const Settings = () => {
  const settings = useSelector(selectSettings, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);
  const dashboard = useSelector(selectDashboard, shallowEqual);
  const dispatch = useAppDispatch();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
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
          await services.audio.initialize(settings.ducks.endpoints.audio);
          const current = ducks.currentAudioDevice;
          if (current.name && current.type) {
            await services.audio.SetAudioDevice({
              input: current,
              output: current,
            });
            const res = await services.audio.CurrentAudioDevice();
            if (res.device) {
              dispatch(setAudioDevice(res.device));
            }
          }
          if (dashboard.currentlyRunning) {
            const active = dashboard.graphs.find(
              (g) => g.id === dashboard.currentlyRunning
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
  }, [
    dispatch,
    settings.ducks.endpoints.audio,
    ducks.currentAudioDevice,
    dashboard.currentlyRunning,
    dashboard.graphs,
  ]);

  const tabValue =
    location.pathname === "/settings/audio" || location.pathname === "/settings/ducks"
      ? location.pathname
      : "/settings/ducks";

  const onTabChange = (_event: React.SyntheticEvent, newValue: string) => {
    if (newValue === "/login") {
      dispatch(logoutUser());
      navigate("/login");
      return;
    }
    navigate(newValue);
  };

  const onListDevices = async () => {
    const response = await services.audio.ListAudioDevices();
    dispatch(setAudioDevices(response.devices ?? []));
  };

  const onSetAudioDevice = async (device: AudioDevice) => {
    if (device.type && device.name) {
      await services.audio.SetAudioDevice({ output: device, input: device });
      const response = await services.audio.CurrentAudioDevice();
      dispatch(setAudioDevice(response.device));
    } else {
      dispatch(setAudioDevice(device));
    }
  };

  return (
    <StyleContainer>
      <StyleBox>
        <StyleTabs
          orientation="vertical"
          variant="scrollable"
          value={tabValue}
          onChange={onTabChange}
          aria-label="Settings navigation"
        >
          <Tab
            label="Audio"
            data-testid="audio-settings"
            value="/settings/audio"
          />
          <Tab
            label="Ducks"
            data-testid="ducks-settings"
            value="/settings/ducks"
          />
          <Tab
            label="Logout"
            data-testid="logout-settings"
            value="/login"
          />
        </StyleTabs>

        <Box sx={{ flexGrow: 1, pl: 2, minWidth: 0, height: "100%" }}>
          <Routes>
            <Route
              path="audio"
              element={
                <AudioSettings
                  onListDevices={() => void onListDevices()}
                  audioDevices={ducks.audioDevices}
                  currentAudioDevice={ducks.currentAudioDevice}
                  onSetAudioDevice={(d) => void onSetAudioDevice(d)}
                />
              }
            />
            <Route
              path="ducks"
              element={
                <DuckSettings
                  settings={settings}
                  ducks={ducks}
                  onClearDucksLogs={() => dispatch(clearDucksLogs())}
                  onStart={services.processRunner.start}
                  onStop={services.processRunner.stop}
                  onRestart={services.processRunner.restart}
                  updateProcessConfig={services.processRunner.setExecConfig}
                  initializeClient={(endpoint) => {
                    void services.audio.initialize(endpoint);
                  }}
                  onSetExe={(exe) => dispatch(setExePath(exe))}
                  onSetConfigPath={(cfg) => dispatch(setConfigPath(cfg))}
                  onSetAudioEndpoint={(ep) => dispatch(setAudioEndpoint(ep))}
                  onSetAuthEndpoint={(ep) => {
                    dispatch(setAuthEndpoint(ep));
                    services.auth.setEndpoint(ep);
                  }}
                  onSetGraphEndpoint={(ep) => {
                    dispatch(setGraphEndpoint(ep));
                    services.graph.setEndpoint(ep);
                  }}
                />
              }
            />
            <Route path="*" element={<Navigate replace to="ducks" />} />
          </Routes>
        </Box>
      </StyleBox>
    </StyleContainer>
  );
};

export default Settings;
