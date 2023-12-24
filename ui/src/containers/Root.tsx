import Grid from "@mui/material/Grid";
import { useTheme } from "@mui/material/styles";
import { Box, styled } from "@mui/system";
import React from "react";
import { connect } from "react-redux";
import { Redirect, Route, Routes, Navigate } from "react-router-dom";
// import { windowMaximize, windowRestore } from "../actions";
// import DebugWindow from "../components/DebugWindow";
import SideBar from "../components/SideBar";
import TopBar from "../components/TopBar";
// import { isDevelopmentEnv } from "../core/utils";
// import { withServices } from "../providers/serviceContext";
// import Account from "./Account";
// import AudioPlayground from "./AudioPlayground";
import AuthRoute from "./AuthRoute";
import Dashboard from "./Dashboard";
import GraphEditor from "./GraphEditor";
import LoginRegister from "./LoginRegister";
// import Search from "./Search";
// import Settings from "./Settings";
// import Soundboard from "./Soundboard";
// import App from "../App";

import { useAppDispatch, selectAuth, selectWindow, selectDucks } from "../store/hooks";
import { shallowEqual, useSelector } from "react-redux";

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

const Root = (props: any) => {
  const auth = useSelector(selectAuth, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);
  // const { isAudioServerRunning, isLoggedIn, ...otherProps } = props;
  const theme = useTheme();
  return (
    <StyledRoot {...props}>
      <TopBar />
      <Grid container spacing={0} columns={2} style={{ height: "100%" }}>
        <Grid item style={{ backgroundColor: theme.palette.primary.main }}>
          {sideBar(auth.isLoggedIn, ducks.isAudioServerRunning)}
        </Grid>
        <Grid item xs>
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
            <Route  path="/graph" element={
              <AuthRoute>
              <GraphEditor />
              </AuthRoute>
              } />
            {/* <AuthRoute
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
            <AuthRoute name="account" path="/account" component={Account} /> */}
            <Route path="/login" element={<LoginRegister />} />
          </Routes>
        </Grid>
      </Grid>
      {/* {isDevelopmentEnv() ? (
        <DebugWindow windowService={props.services.window} />
      ) : null} */}
    </StyledRoot>
  );
};

// const mapDispatchToProps = {
//   windowMaximize,
//   windowRestore,
// };
// const mapStateToProps = (state) => {
//   return {
//     isAudioServerRunning: state.ducks.isRunning,
//     isLoggedIn: state.auth.isLoggedIn,
//     window: state.window,
//   };
// };

// export default connect(mapStateToProps, mapDispatchToProps)(withServices(Root));
export default Root;
