import { routerMiddleware } from "connected-react-router";
import { createHashHistory } from "history";
import { configureStore as reduxConfigureStore } from '@reduxjs/toolkit'
// import { applyMiddleware, compose } from "redux";
import { persistReducer, persistStore } from "redux-persist";
import storage from "redux-persist/lib/storage";
// import thunk from "redux-thunk";
// import createElectronStorage from "redux-persist-electron-storage";
import createRootReducer from "../reducers";
// import { configureServicesSingleton } from "../services/configureServices";

export const history = createHashHistory();

const persistConfig = {
  key: "root",
  version: 1,
  storage: storage,
};

const rootReducer = createRootReducer(history);

const persistedReducer = persistReducer(
  persistConfig,
  rootReducer
);

const storeRehydrationComplete = (store: any) => () => {
  // console.log("storeRehydrationComplete");
  // let services = configureServicesSingleton(
  //   {
  //     auth: {
  //       token: store.getState().auth.token,
  //       endpoint: store.getState().settings.ducks.endpoints.auth,
  //     },
  //     graph: {
  //       token: store.getState().auth.token,
  //       endpoint: store.getState().settings.ducks.endpoints.graph,
  //     },
  //     keybindings: store.getState().soundboard.keyMap,
  //   },
  //   true
  // );
  // services.graph.setAccessToken(store.getState().auth.token);
};

const configureStore = (preloadedState: any) => {
  // const composeEnhancer =
  //   window.__REDUX_DEVTOOLS_EXTENSION_COMPOSE__ || compose;

  // const middlewares = [routerMiddleware(history), thunk];
  // const enhancers = [applyMiddleware(...middlewares)];
  const store = reduxConfigureStore({
    reducer: persistedReducer,
    middleware: (getDefaultMiddleware) => {
      const middleware = getDefaultMiddleware({serializableCheck: false}).concat(
        routerMiddleware(history)
      );

      return middleware;
    },
    preloadedState,
  });
    // persistedReducer,
    // preloadedState,
    // composeEnhancer(...enhancers)
  // );

  let persistor = persistStore(store, null, storeRehydrationComplete(store));

  return { store, persistor };
};

export default configureStore;
