import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
// import App from "./App";
import reportWebVitals from "./reportWebVitals";
import Boostrap from "./containers/Bootstrap";
import Root from './containers/Root';
import defaults from "./store/defaults";
import configureStore, { history } from "./store";
import configureTheme from "./theme";

const { store, persistor } = configureStore(defaults);
const services = {};
const theme = configureTheme();

const root = ReactDOM.createRoot(
  document.getElementById("root") as HTMLElement
);

root.render(
  <Boostrap
    store={store}
    loading={null}
    persistor={persistor}
    services={services}
    history={history}
    theme={theme}
  >
    <Root />
  </Boostrap>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
