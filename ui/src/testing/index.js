import { MemoryRouter } from "react-router-dom";
import Boiler from "../containers/Boiler";
import configureServices from "../services/configureServices";
import configureStore, { history } from "../store";
import configureTheme from "../theme";

const getStoreAndPersistor = (props) => {
  if (
    typeof props.store !== "undefined" &&
    typeof props.persistor !== "undefined"
  ) {
    return {
      store: props.store,
      persistor: props.persistor,
    };
  }
  return configureStore({});
};

const getServices = (store, props) => {
  if (typeof props.services !== "undefined") {
    return props.services;
  }

  return configureServices({
    auth: {
      token: store.getState().auth.token,
      endpoint: store.getState().settings.ducks.endpoints.auth,
    },
    graph: {
      token: store.getState().auth.token,
      endpoint: store.getState().settings.ducks.endpoints.graph,
    },
  });
};
const Harness = (props) => {
  const { store, persistor } = getStoreAndPersistor(props);

  const theme = configureTheme();
  const services = getServices(store, props);

  return (
    <Boiler
      store={store}
      persistor={persistor}
      history={history}
      services={services}
      theme={theme}
      router={MemoryRouter}
      testing
      {...props.extraProps}
    >
      {props.children}
    </Boiler>
  );
};

export { Harness };
