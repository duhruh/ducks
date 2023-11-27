import React from "react";
import ReactDOM from "react-dom";
import Boiler from "./containers/Boiler";
import Root from "./containers/Root";
import "./index.css";
import reportWebVitals from "./reportWebVitals";
import { configureServicesSingleton } from "./services/configureServices";
import configureStore, { history } from "./store";
import configureTheme from "./theme";
const preloadedState = {
  settings: {
    ducks: {
      exe: process.env.REACT_APP_DUCKS_EXE_PATH,
      configPath: process.env.REACT_APP_DUCK_CONFIG_PATH,
      // endpoint: "dont use", //process.env.REACT_APP_DUCKS_URL,
      endpoints: {
        audio: process.env.REACT_APP_DUCKS_URL,
        auth: process.env.REACT_APP_AUTH_URL,
        graph: process.env.REACT_APP_GRAPH_URL,
      },
      logs: [],
    },
    auth: {
      refreshBeforeTokenExpire: 60000,
    },
  },
  plugins: {
    filter: "",
    plugins: [
      {
        name: "reagate-standalone",
        descriptiveName: "ReaGate (ReaPlugs Edition)",
        pluginFormatName: "VST",
        category: "Effect",
        manufacturerName: "Cockos",
        version: "1.1.0.0",
        fileOrIdentifier:
          "C:\\Program Files\\Steinberg\\VstPlugins\\ReaPlugs\\reagate-standalone.dll",
        id: 1919248244,
        numInputChannels: 4,
        numOutputChannels: 2,
      },
    ],
  },
};
console.log("going to configure store");
const { store, persistor } = configureStore(preloadedState);
const theme = configureTheme();
const services = configureServicesSingleton({
  auth: {
    token: store.getState().auth.token,
    endpoint: store.getState().settings.ducks.endpoints.auth,
  },
  graph: {
    token: store.getState().auth.token,
    endpoint: store.getState().settings.ducks.endpoints.graph,
  },
  keybindings: store.getState().soundboard.keyMap,
});

ReactDOM.render(
  <Boiler
    store={store}
    loading={null}
    persistor={persistor}
    services={services}
    history={history}
    theme={theme}
  >
    <Root />
  </Boiler>,
  document.getElementById("root")
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
