// import { routerMiddleware } from "connected-react-router";
import { createBrowserHistory } from "history";
import { applyMiddleware, compose, createStore } from "redux";
import { createReduxHistoryContext } from "redux-first-history";
import { persistReducer, persistStore } from "redux-persist";
import storage from "redux-persist/lib/storage";
import thunk from "redux-thunk";
// import createElectronStorage from "redux-persist-electron-storage";
import createRootReducer from "../reducers";
import { configureServicesSingleton } from "../services/configureServices";

const { createReduxHistory, routerMiddleware, routerReducer } =
  createReduxHistoryContext({
    history: createBrowserHistory(),
    //other options if needed
  });

export const historyFromStore = (store) => {
  return createReduxHistory(store);
};

const persistConfig = {
  key: "root",
  storage: storage,
};

const persistedReducer = persistReducer(
  persistConfig,
  createRootReducer(routerReducer)
);

const storeRehydrationComplete = (store) => () => {
  console.log("storeRehydrationComplete");
  let services = configureServicesSingleton(
    {
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
      keybindings: store.getState().soundboard.keyMap,
    },
    true
  );
  services.graph.setAccessToken(store.getState().auth.token);
};

const configureStore = (preloadedState) => {
  const composeEnhancer =
    window.__REDUX_DEVTOOLS_EXTENSION_COMPOSE__ || compose;

  const middlewares = [routerMiddleware, thunk];
  const enhancers = [applyMiddleware(...middlewares)];
  const store = createStore(
    persistedReducer,
    preloadedState,
    composeEnhancer(...enhancers)
  );

  let persistor = persistStore(store, null, storeRehydrationComplete(store));

  return { store, persistor };
};

export default configureStore;
