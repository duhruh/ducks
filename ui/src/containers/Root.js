import Grid from "@mui/material/Grid";
import { useTheme } from "@mui/material/styles";
import { Box, styled } from "@mui/system";
import React from "react";
import { connect } from "react-redux";
import { Redirect, Route, Switch } from "react-router-dom";
// import { CompatRoute as Route, Comoat } from "react-router-dom-v5-compat";
import { windowMaximize, windowRestore } from "../actions";
import DebugWindow from "../components/DebugWindow";
import SideBar from "../components/SideBar";
import TopBar from "../components/TopBar";
import { isDevelopmentEnv } from "../core/utils";
import { withServices } from "../providers/serviceContext";
import Account from "./Account";
// import AudioPlayground from "./AudioPlayground";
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
});

const sideBar = (isLoggedIn, isAudioServerRunning) => {
  if (!isLoggedIn) {
    return null;
  }

  return <SideBar isRunning={isAudioServerRunning} />;
};

const Root = (props) => {
  const { isAudioServerRunning, isLoggedIn, ...otherProps } = props;
  const theme = useTheme();
  // const services = { registerCallbacks: Function.prototype };
  return (
    <StyledRoot {...otherProps}>
      <TopBar
        isLoggedIn={isLoggedIn}
        windowService={props.services.window}
        window={props.window}
        onWindowMaximized={props.windowMaximize}
        onWindowRestored={props.windowRestore}
      />
      <Grid container spacing={0} columns={2} style={{ height: "100%" }}>
        <Grid item style={{ backgroundColor: theme.palette.primary.main }}>
          {sideBar(isLoggedIn, isAudioServerRunning)}
        </Grid>
        <Grid item xs>
          <Switch>
            <Route exact path="/" render={() => <Redirect to="dashboard" />} />
            <AuthRoute
              name="dashboard"
              path="/dashboard"
              component={Dashboard}
            />
            <AuthRoute name="graph" path="/graph" component={GraphEditor} />
            <AuthRoute name="search" path="/search" component={Search} />
            <AuthRoute
              name="soundboard"
              path="/soundboard"
              component={Soundboard}
            />
            <AuthRoute name="settings" path="/settings" component={Settings} />
            <AuthRoute name="account" path="/account" component={Account} />
            <Route name="login" path="/login" component={LoginRegister} />
          </Switch>
        </Grid>
      </Grid>
      {isDevelopmentEnv() ? (
        <DebugWindow windowService={props.services.window} />
      ) : null}
    </StyledRoot>
  );
};

const mapDispatchToProps = {
  windowMaximize,
  windowRestore,
};
const mapStateToProps = (state) => {
  return {
    isAudioServerRunning: state.ducks.isRunning,
    isLoggedIn: state.auth.isLoggedIn,
    window: state.window,
  };
};

export default connect(mapStateToProps, mapDispatchToProps)(withServices(Root));
