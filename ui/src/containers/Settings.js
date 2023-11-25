import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import { styled } from "@mui/material/styles";
import { Component } from "react";
import { connect } from "react-redux";
import { Route, withRouter } from "react-router-dom";
import {
  addDucksLog,
  clearDucksLogs,
  logoutUser,
  setAudioDevice,
  setAudioDevices,
  setConfigPath,
  setEndpoint,
  setExePath,
  toggleDucksIsRunning,
  toggleDucksIsStarted,
} from "../actions";
import AudioSettings from "../components/AudioSettings";
import DuckSettings from "../components/DuckSettings";
import { withServices } from "../providers/serviceContext";

const StyleContainer = styled(Container)(({ theme }) => ({
  height: "100%",
  paddingTop: "20px",
  paddingBottom: "20px",
}));

const StyleBox = styled(Box)(({ theme }) => ({
  flexGrow: 1,
  bgcolor: "background.paper",
  display: "flex",
  height: "100%",
}));

const StyleTabs = styled(Tabs)(({ theme }) => ({
  borderRight: 1,
  borderColor: "divider",
  minWidth: "100px",
}));

class Settings extends Component {
  onTabChange = (event, newValue) => {
    this.props.history.push(newValue);
  };

  getLocation = () => {
    if (
      this.props.location.pathname === "/settings" ||
      this.props.location.pathname === "/settings/settings"
    ) {
      return false;
    }

    return this.props.location.pathname;
  };
  onListDevices = async () => {
    let response = await this.props.services.audio.ListAudioDevices();
    this.props.setAudioDevices(response.devices);
  };
  onSetAudioDevice = async (device) => {
    if (device.type !== "" && device.name !== "") {
      await this.props.services.audio.SetAudioDevice({
        output: device,
        input: device,
      });
      let response = await this.props.services.audio.CurrentAudioDevice();
      // console.log(response);
      this.props.setAudioDevice(response.device);
    } else {
      this.props.setAudioDevice(device);
    }
  };
  // TODO: debug function?
  // forceStart = () => {
  //   this.props.toggleDucksIsStarted(true);
  //   this.props.toggleDucksIsRunning(true);
  // };
  logout = () => {
    this.props.logoutUser();
  };
  render() {
    // console.log(this.props.ducks);
    return (
      <StyleContainer>
        <StyleBox>
          <StyleTabs
            orientation="vertical"
            variant="scrollable"
            value={this.getLocation()}
            onChange={this.onTabChange}
            aria-label="Vertical tabs example"
          >
            <Tab
              label="Audio"
              id="vertical-tab-0"
              data-testid={"audio-settings"}
              aria-controls="vertical-tabpanel-0"
              value="/settings/audio"
            />
            <Tab
              label="Ducks"
              id="vertical-tab-1"
              data-testid={"ducks-settings"}
              aria-controls="vertical-tabpanel-1"
              value="/settings/ducks"
            />
            <Tab
              label="Logout"
              id="vertical-tab-2"
              data-testid={"logout-settings"}
              aria-controls="vertical-tabpanel-2"
              value="/login"
              onClick={this.logout}
            />
          </StyleTabs>

          <Route
            path="/settings/audio"
            name="settings.audio"
            children={({ match }) => {
              if (!!match) {
                return (
                  <AudioSettings
                    onListDevices={this.onListDevices}
                    audioDevices={this.props.ducks.audioDevices}
                    currentAudioDevice={this.props.ducks.currentAudioDevice}
                    onSetAudioDevice={this.onSetAudioDevice}
                  />
                );
              }
              return null;
            }}
          />
          <Route
            path="/settings/ducks"
            name="settings.ducks"
            children={({ match }) => {
              if (!!match) {
                return (
                  <DuckSettings
                    settings={this.props.settings}
                    ducks={this.props.ducks}
                    onDucksLogAdded={this.props.addDucksLog}
                    onClearDucksLogs={this.props.clearDucksLogs}
                    onStart={this.props.services.processRunner.start}
                    onStop={this.props.services.processRunner.stop}
                    onRestart={this.props.services.processRunner.restart}
                    updateProcessConfig={
                      this.props.services.processRunner.setExecConfig
                    }
                    initializeClient={this.props.services.audio.initialize}
                    onSetExe={this.props.setExePath}
                    onSetConfigPath={this.props.setConfigPath}
                    onSetEndpoint={this.props.setEndpoint}
                  />
                );
              }
              return null;
            }}
          />
        </StyleBox>
      </StyleContainer>
    );
  }
}

/**
 * after initialize try setting the current audio device if one available.
 * @param {*} props
 * @param {*} device
 */
const trySetCurrentDevice = async (
  device,
  dashboard,
  audioService,
  setAudioDevice
) => {
  if (device.name === "" || device.type === "") {
    return;
  }

  await audioService.SetAudioDevice({
    output: device,
    input: device,
  });

  let response = await audioService.CurrentAudioDevice();
  setAudioDevice(response.device);
  trySetGraph(dashboard, audioService);
};

/**
 * we try to set the currently running graph at startup for ease of use.
 * @param {*} props
 */
const trySetGraph = async (dashboard, audioService) => {
  if (dashboard.currentlyRunning === "") {
    return;
  }

  let graph = dashboard.graphs.find(
    (graph) => graph.id === dashboard.currentlyRunning
  );

  if (typeof graph === "undefined") {
    return;
  }

  await audioService.CreateGraph({ graph });
  await audioService.EnableGraph({ graph });
};

const ServiceWrap = (props) => {
  const { services } = props;

  services.processRunner.onLogs(props.addDucksLog);
  services.processRunner.onStart(() => {
    props.toggleDucksIsStarted(true);
  });
  services.processRunner.onRunning(() => {
    props.toggleDucksIsRunning(true);
    services.audio.initialize(props.settings.ducks.endpoints.audio);
    trySetCurrentDevice(
      props.ducks.currentAudioDevice,
      props.dashboard,
      services.audio,
      props.setAudioDevice
    );
  });
  services.processRunner.onStop(() => {
    props.toggleDucksIsRunning(false);
    props.toggleDucksIsStarted(false);
  });

  return <Settings {...props} />;
};

const mapDispatchToProps = {
  addDucksLog,
  clearDucksLogs,
  toggleDucksIsStarted,
  toggleDucksIsRunning,
  setAudioDevices,
  setAudioDevice,
  setExePath,
  setConfigPath,
  setEndpoint,
  logoutUser,
};

const mapStateToProps = (state) => {
  return {
    settings: state.settings,
    ducks: state.ducks,
    dashboard: state.dashboard,
  };
};

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(withRouter(withServices(ServiceWrap)));
