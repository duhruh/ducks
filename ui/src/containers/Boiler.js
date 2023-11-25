import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import React from "react";
import { Provider } from "react-redux";
import { BrowserRouter as ReactRouter } from "react-router-dom";
import { CompatRouter } from "react-router-dom-v5-compat";
import { PersistGate } from "redux-persist/integration/react";
import ServiceProvider from "../providers/ServiceProvider";

const Router = (props) => {
  if (props.testing) {
    let Rou = props.router;
    return <Rou {...props.routerProps}>{props.children}</Rou>;
  }
  return <ReactRouter history={props.history}>{props.children}</ReactRouter>;
};
const Boiler = (props) => {
  return (
    <Provider store={props.store}>
      <PersistGate loading={props.loading} persistor={props.persistor}>
        <ServiceProvider services={props.services}>
          <Router {...props}>
            <CompatRouter>
              <React.StrictMode>
                <ThemeProvider theme={props.theme}>
                  <CssBaseline />
                  {props.children}
                </ThemeProvider>
              </React.StrictMode>
            </CompatRouter>
          </Router>
        </ServiceProvider>
      </PersistGate>
    </Provider>
  );
};

export default Boiler;
