import { configureStore as reduxConfigureStore } from "@reduxjs/toolkit";
import { createMigrate, persistReducer, persistStore, type PersistedState } from "redux-persist";
import storage from "redux-persist/lib/storage";
import rootReducer from "../reducers";
import {
  LEGACY_LOCAL_API_ENDPOINT,
  getDefaultAuthEndpoint,
  getDefaultGraphEndpoint,
  resolveAuthEndpoint,
  resolveGraphEndpoint,
} from "../reducers/settings";
import { seedDefaultSoundsIfNeeded } from "../reducers/soundboard";
import configureServices, { type Services } from "../services/configureServices";

const normalizePersistedEndpoint = (
  value: unknown,
  defaultEndpoint: string
): string => {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (
    !trimmed ||
    trimmed === LEGACY_LOCAL_API_ENDPOINT ||
    trimmed === defaultEndpoint
  ) {
    return "";
  }
  return trimmed;
};

export const migratePersistedState = (
  state: PersistedState
): PersistedState => {
  if (!state || typeof state !== "object") {
    return state;
  }

  const candidate = state as PersistedState & {
    settings?: {
      ducks?: {
        endpoints?: {
          audio?: string;
          auth?: string;
          graph?: string;
        };
      };
    };
  };

  const endpoints = candidate.settings?.ducks?.endpoints;
  if (!endpoints) {
    return state;
  }

  return {
    ...candidate,
    settings: {
      ...candidate.settings,
      ducks: {
        ...candidate.settings?.ducks,
        endpoints: {
          ...endpoints,
          auth: normalizePersistedEndpoint(
            endpoints.auth,
            getDefaultAuthEndpoint()
          ),
          graph: normalizePersistedEndpoint(
            endpoints.graph,
            getDefaultGraphEndpoint()
          ),
        },
      },
    },
  } as PersistedState;
};

const migrations = {
  2: migratePersistedState,
};

const persistConfig = {
  key: "root",
  version: 2,
  storage,
  blacklist: ["search"],
  migrate: createMigrate(migrations, { debug: false }),
};

const persistedReducer = persistReducer(persistConfig, rootReducer);

export const services: Services = configureServices({
  auth: {
    token: "",
    endpoint: getDefaultAuthEndpoint(),
  },
  graph: {
    token: "",
    endpoint: getDefaultGraphEndpoint(),
  },
  keybindings: {},
});

const syncServicesFromState = (
  activeServices: Services,
  state: ReturnType<typeof rootReducer>
): void => {
  activeServices.auth.setEndpoint(
    resolveAuthEndpoint(state.settings.ducks.endpoints.auth)
  );
  activeServices.auth.setAccessToken(state.auth.token);
  activeServices.graph.setEndpoint(
    resolveGraphEndpoint(state.settings.ducks.endpoints.graph)
  );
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
