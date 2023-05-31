import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import { ConnectedRouter } from "connected-react-router";
import React from "react";
import { Provider } from "react-redux";
import { PersistGate } from "redux-persist/integration/react";
import ServiceProvider from "../providers/ServiceProvider";

const Router = (props) => {
  if (props.testing) {
    let Rou = props.router;
    return <Rou {...props.routerProps}>{props.children}</Rou>;
  }
  return (
    <ConnectedRouter history={props.history}>{props.children}</ConnectedRouter>
  );
};
const Boiler = (props) => {
  return (
    <Provider store={props.store}>
      <PersistGate loading={props.loading} persistor={props.persistor}>
        <ServiceProvider services={props.services}>
          <Router {...props}>
            <React.StrictMode>
              <ThemeProvider theme={props.theme}>
                <CssBaseline />
                {props.children}
              </ThemeProvider>
            </React.StrictMode>
          </Router>
        </ServiceProvider>
      </PersistGate>
    </Provider>
  );
};

export default Boiler;
