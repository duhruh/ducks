import jwt_decode from "jwt-decode";
import React, { useEffect } from "react";
import { connect } from "react-redux";
import { Redirect } from "react-router-dom";
import {
  logoutUser,
  setAuthIsUpdatingToken,
  setAuthUserToken,
} from "../actions";

import { CompatRoute as Route } from "react-router-dom-v5-compat";
import { withServices } from "../providers/serviceContext";

const refreshAuthToken = async (
  auth,
  authService,
  setAuthUserToken,
  graphService,
  authUpdating
) => {
  console.log("refreshing");
  authUpdating(true);
  const { body } = await authService.loginUser({
    user: {
      email: auth.email,
      password: auth.password,
    },
  });
  graphService.setAccessToken(body.accessToken.token);
  setAuthUserToken(body.accessToken.token);
  authUpdating(false);
  //   service.loginUser()
};

const AuthRoute = (props) => {
  useEffect(() => {
    if (props.auth.token === "") {
      return;
    }
    const token = jwt_decode(props.auth.token);

    let tokenExp = new Date(token.exp * 1000);
    const diff = tokenExp - Date.now();

    if (diff < 0) {
      props.logoutUser();
      return;
    }

    const eagerness = props.settings.auth.refreshBeforeTokenExpire;
    const refreshIn = diff - eagerness;

    const interval = setInterval(() => {
      refreshAuthToken(
        props.auth,
        props.services.auth,
        props.setAuthUserToken,
        props.services.graph,
        props.setAuthIsUpdatingToken
      );
    }, refreshIn);
    return () => clearInterval(interval);
  }, [props]);

  const { isLoggedIn } = props.auth;
  if (isLoggedIn) {
    return <Route {...props} />;
  }

  return <Redirect to="/login" />;
};

const mapStateToProps = (state) => ({
  auth: state.auth,
  settings: state.settings,
});

const mapDispatchToProps = {
  setAuthUserToken,
  logoutUser,
  setAuthIsUpdatingToken,
};

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(withServices(AuthRoute));
