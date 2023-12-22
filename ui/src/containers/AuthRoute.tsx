import {jwtDecode } from "jwt-decode";
import React, { useEffect } from "react";
// import { connect } from "react-redux";
import { Navigate, Route } from "react-router-dom";
import { shallowEqual, useSelector } from "react-redux";
import {
  logoutUser,
  // setAuthIsUpdatingToken,
  // setAuthUserToken,
  refreshAuthToken,
} from "../reducers/auth";
import { useAppDispatch, selectAuth } from "../store/hooks";
// import { withServices } from "../providers/serviceContext";

// const refreshAuthToken = async (
//   auth,
//   authService,
//   setAuthUserToken,
//   graphService,
//   authUpdating
// ) => {
//   console.log("refreshing");
//   authUpdating(true);
//   const { body } = await authService.loginUser({
//     user: {
//       email: auth.email,
//       password: auth.password,
//     },
//   });
//   graphService.setAccessToken(body.accessToken.token);
//   setAuthUserToken(body.accessToken.token);
//   authUpdating(false);
//   //   service.loginUser()
// };

const AuthRoute = ({redirectPath = "/login", children}) => {
  const auth = useSelector(selectAuth, shallowEqual);
  const dispatch = useAppDispatch();
  const settings = {auth: 10};

  useEffect(() => {
    if (auth.token === "") {
      return;
    }
    const token = jwtDecode(auth.token);

    let tokenExp = new Date(token.exp * 1000);
    const diff = tokenExp - Date.now();

    if (diff < 0) {
      dispatch(logoutUser());
      return;
    }

    const eagerness = settings.auth.refreshBeforeTokenExpire;
    const refreshIn = diff - eagerness;

    const interval = setInterval(() => {
      refreshAuthToken(auth);
    }, refreshIn);
    return () => clearInterval(interval);
  }, [auth]);
  console.log("fjdklsfjlsdjfk")
  const { isLoggedIn } = auth;
  if (!isLoggedIn) {
    return <Navigate replace to={redirectPath} />;
  }

  return children;
};

export default AuthRoute;

// const mapStateToProps = (state) => ({
//   auth: state.auth,
//   settings: state.settings,
// });

// const mapDispatchToProps = {
//   setAuthUserToken,
//   logoutUser,
//   setAuthIsUpdatingToken,
// };

// export default connect(
//   mapStateToProps,
//   mapDispatchToProps
// )(withServices(AuthRoute));
