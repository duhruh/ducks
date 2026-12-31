import { configureStore as reduxConfigureStore } from "@reduxjs/toolkit";
import { persistReducer, persistStore } from "redux-persist";
import storage from "redux-persist/lib/storage";
import rootReducer from "../reducers";
import { seedDefaultSoundsIfNeeded } from "../reducers/soundboard";
import configureServices, { type Services } from "../services/configureServices";

const persistConfig = {
  key: "root",
  version: 1,
  storage,
  blacklist: ["search"],
};

const persistedReducer = persistReducer(persistConfig, rootReducer);

export const services: Services = configureServices({
  auth: {
    token: "",
    endpoint: import.meta.env.VITE_AUTH_URL ?? "http://127.0.0.1:8081",
  },
  graph: {
    token: "",
    endpoint: import.meta.env.VITE_GRAPH_URL ?? "http://127.0.0.1:8081",
  },
  keybindings: {},
});

const syncServicesFromState = (
  activeServices: Services,
  state: ReturnType<typeof rootReducer>
): void => {
  activeServices.auth.setEndpoint(state.settings.ducks.endpoints.auth);
  activeServices.auth.setAccessToken(state.auth.token);
  activeServices.graph.setEndpoint(state.settings.ducks.endpoints.graph);
  activeServices.graph.setAccessToken(state.auth.token);

  activeServices.keybinding.unregisterAllKeybindings();
  for (const key of Object.keys(state.soundboard.keyMap)) {
    activeServices.keybinding.registerKeybinding(state.soundboard.keyMap[key]);
  }
};

export function createAppStore(
  preloadedState?: Partial<ReturnType<typeof rootReducer>>,
  customServices: Services = services
) {
  const store = reduxConfigureStore({
    reducer: persistedReducer,
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        serializableCheck: false,
        thunk: {
          extraArgument: { services: customServices },
        },
      }),
    preloadedState: preloadedState as never,
  });

  const persistor = persistStore(store, null, () => {
    store.dispatch(seedDefaultSoundsIfNeeded());
    syncServicesFromState(customServices, store.getState());
  });

  return { store, persistor };
}

export const { store, persistor } = createAppStore();
