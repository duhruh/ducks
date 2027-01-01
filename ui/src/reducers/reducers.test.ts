import { configureStore } from "@reduxjs/toolkit";
import { describe, expect, it, vi } from "vitest";
import rootReducer from "./index";
import {
  continueOffline,
  enterDemoMode,
  logoutUser,
  setAuthIsUpdatingToken,
  setAuthUserToken,
} from "./auth";
import { createAndEnable, deleteSavedGraph } from "./dashboard";
import { toggleFavoriteUuid } from "./search";
import { dismissGraphMessage, addGraphMessage, updateOwnedGraph } from "./graph";
import { updatePlugin } from "./plugins";
import {
  addDucksLog,
  clearDucksLogs,
  resetBackendEndpoints,
  resolveAuthEndpoint,
  resolveGraphEndpoint,
  setAuthEndpoint,
  setDeveloperMode,
  setGraphEndpoint,
} from "./settings";
import { migratePersistedState } from "../store";
import {
  addSoundboardSound,
  deleteSoundboardSound,
  restoreDefaultSounds,
  seedDefaultSoundsIfNeeded,
  setKeyMap,
  setPlaybackDevice,
  setPlaybackDevices,
  setSoundVolume,
} from "./soundboard";
import { DEFAULT_SOUNDBOARD_SOUNDS } from "../data/defaultSounds";
import { generateSoundKey } from "../components/soundboard/utils";
import configureServices from "../services/configureServices";

describe("Redux Toolkit reducers", () => {
  it("defaults auth.isLoggedIn to false and toggles isUpdating cleanly", () => {
    const store = configureStore({ reducer: rootReducer });
    expect(store.getState().auth.isLoggedIn).toBe(false);

    store.dispatch(setAuthIsUpdatingToken(true));
    expect(store.getState().auth.isUpdating).toBe(true);

    store.dispatch(setAuthUserToken("abc"));
    expect(store.getState().auth.isLoggedIn).toBe(true);

    store.dispatch(logoutUser());
    expect(store.getState().auth.isLoggedIn).toBe(false);
    expect(store.getState().auth.isOffline).toBe(false);
    expect(store.getState().auth.token).toBe("");
  });

  it("supports continueOffline and resets isOffline on login/logout", () => {
    const store = configureStore({ reducer: rootReducer });
    expect(store.getState().auth.isOffline).toBe(false);

    store.dispatch(continueOffline());
    expect(store.getState().auth.isOffline).toBe(true);
    expect(store.getState().auth.isLoggedIn).toBe(true);
    expect(store.getState().auth.token).toBe("");
    expect(store.getState().auth.user.username).toBe("Local User");

    store.dispatch(logoutUser());
    expect(store.getState().auth.isOffline).toBe(false);
    expect(store.getState().auth.isLoggedIn).toBe(false);

    store.dispatch(continueOffline());
    store.dispatch(setAuthUserToken("jwt-token"));
    expect(store.getState().auth.isOffline).toBe(false);
    expect(store.getState().auth.isDemo).toBe(false);
    expect(store.getState().auth.isLoggedIn).toBe(true);
  });

  it("supports enterDemoMode, hydrates dashboard and search, and resets on logout", () => {
    const store = configureStore({ reducer: rootReducer });
    expect(store.getState().auth.isDemo).toBe(false);

    store.dispatch(enterDemoMode());
    expect(store.getState().auth.isDemo).toBe(true);
    expect(store.getState().auth.isOffline).toBe(true);
    expect(store.getState().auth.isLoggedIn).toBe(true);
    expect(store.getState().auth.user.username).toBe("DJ Quack");
    expect(store.getState().dashboard.graphs).toHaveLength(4);
    expect(store.getState().dashboard.currentlyRunning).toBe("Podcast Vocal Chain");
    expect(store.getState().search.graphs).toHaveLength(6);
    expect(store.getState().search.favoriteUuids.length).toBeGreaterThan(0);

    // Deleting the running graph clears currentlyRunning
    store.dispatch(deleteSavedGraph("Podcast Vocal Chain"));
    expect(store.getState().dashboard.graphs).toHaveLength(3);
    expect(store.getState().dashboard.currentlyRunning).toBe("");

    // Toggling favorite updates favoriteUuids
    const targetUuid = store.getState().search.graphs[1].uuid!;
    store.dispatch(toggleFavoriteUuid(targetUuid));
    expect(store.getState().search.favoriteUuids).toContain(targetUuid);
    store.dispatch(toggleFavoriteUuid(targetUuid));
    expect(store.getState().search.favoriteUuids).not.toContain(targetUuid);

    // Switching to offline resets isDemo
    store.dispatch(continueOffline());
    expect(store.getState().auth.isDemo).toBe(false);
    expect(store.getState().auth.isOffline).toBe(true);

    // Logging out resets auth, dashboard, and search
    store.dispatch(enterDemoMode());
    store.dispatch(logoutUser());
    expect(store.getState().auth.isDemo).toBe(false);
    expect(store.getState().auth.isOffline).toBe(false);
    expect(store.getState().auth.isLoggedIn).toBe(false);
    expect(store.getState().dashboard.graphs).toHaveLength(0);
    expect(store.getState().dashboard.currentlyRunning).toBe("");
    expect(store.getState().search.graphs).toHaveLength(0);
    expect(store.getState().search.favoriteUuids).toHaveLength(0);
  });

  it("runs createAndEnable sequentially (CreateGraph before EnableGraph)", async () => {
    const order: string[] = [];
    const services = configureServices({
      auth: { endpoint: "http://localhost", token: "" },
      graph: { endpoint: "http://localhost", token: "" },
      keybindings: {},
    });
    services.audio.CreateGraph = vi.fn(async ({ graph }) => {
      await new Promise((r) => setTimeout(r, 15));
      order.push("create");
      return { graph };
    });
    services.audio.EnableGraph = vi.fn(async () => {
      order.push("enable");
      return {};
    });

    const store = configureStore({
      reducer: rootReducer,
      middleware: (g) => g({ thunk: { extraArgument: { services } } }),
    });

    await store.dispatch(
      createAndEnable({ id: "g1", nodes: [], connections: [] })
    );
    expect(order).toEqual(["create", "enable"]);
    expect(store.getState().dashboard.currentlyRunning).toBe("g1");
  });

  it("handles graph messages, updateOwnedGraph immutably, and plugin updates safely", async () => {
    const services = configureServices({
      auth: { endpoint: "http://localhost", token: "" },
      graph: { endpoint: "http://localhost", token: "" },
      keybindings: {},
    });
    const store = configureStore({
      reducer: rootReducer,
      middleware: (g) => g({ thunk: { extraArgument: { services } } }),
    });

    store.dispatch(addGraphMessage({ severity: "info", text: "Hello" }));
    expect(store.getState().graph.messages).toHaveLength(1);
    store.dispatch(dismissGraphMessage("Hello"));
    expect(store.getState().graph.messages).toHaveLength(0);

    const owned = store.getState().graph.ownedGraph;
    await store.dispatch(
      updateOwnedGraph({
        editGraph: { id: "new-id", nodes: [], connections: [] },
        ownedGraph: owned,
      })
    );
    expect(store.getState().graph.ownedGraph.graph.id).toBe("new-id");

    // updatePlugin appends cleanly if not yet present (no index -1 mutation)
    store.dispatch(
      updatePlugin({
        name: "eq",
        descriptiveName: "EQ",
        version: "1.0",
        numInputChannels: 2,
        numOutputChannels: 2,
      })
    );
    expect(store.getState().plugins.plugins).toHaveLength(1);
  });

  it("manages settings logs and soundboard sounds", () => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(addDucksLog("line 1"));
    expect(store.getState().settings.ducks.logs).toEqual(["line 1"]);
    store.dispatch(clearDucksLogs());
    expect(store.getState().settings.ducks.logs).toEqual([]);

    expect(store.getState().settings.ducks.developerMode).toBe(false);
    store.dispatch(setDeveloperMode(true));
    expect(store.getState().settings.ducks.developerMode).toBe(true);
    store.dispatch(setDeveloperMode(false));
    expect(store.getState().settings.ducks.developerMode).toBe(false);

    const initialSoundCount = store.getState().soundboard.sounds.length;
    expect(initialSoundCount).toBe(DEFAULT_SOUNDBOARD_SOUNDS.length);
    expect(store.getState().soundboard.sounds.map((s) => s.name)).toEqual([
      "Sub Drop",
      "Quack Alert",
      "Rimshot",
      "Stab Hit",
      "Swoosh",
      "Ping",
    ]);

    store.dispatch(addSoundboardSound({ uuid: "s1", path: "a.wav", volume: 0.5 }));
    const added = store.getState().soundboard.sounds.find((s) => s.uuid === "s1");
    expect(added).toBeDefined();
    store.dispatch(setSoundVolume({ uuid: "s1", volume: 0.9 }));
    expect(
      store.getState().soundboard.sounds.find((s) => s.uuid === "s1")?.volume
    ).toBe(0.9);
    store.dispatch(deleteSoundboardSound("s1"));
    expect(store.getState().soundboard.sounds).toHaveLength(initialSoundCount);
  });

  it("seeds default sounds once for legacy persisted state and restores missing defaults without duplicates", () => {
    const legacyStore = configureStore({
      reducer: rootReducer,
      preloadedState: {
        soundboard: {
          sounds: [{ uuid: "user-1", name: "My Clip", path: "C:/clips/my.wav", volume: 0.6 }],
          keyMap: {},
          playbackDevice: "default",
          devices: [],
        },
      },
    });

    legacyStore.dispatch(seedDefaultSoundsIfNeeded());
    expect(legacyStore.getState().soundboard.defaultsSeeded).toBe(true);
    expect(legacyStore.getState().soundboard.sounds).toHaveLength(1 + DEFAULT_SOUNDBOARD_SOUNDS.length);
    expect(legacyStore.getState().soundboard.sounds[0].uuid).toBe("user-1");

    // Deleting a default after seeding should stick on subsequent seed checks
    legacyStore.dispatch(deleteSoundboardSound("default-sound-ping"));
    expect(legacyStore.getState().soundboard.sounds.some((s) => s.uuid === "default-sound-ping")).toBe(false);
    legacyStore.dispatch(seedDefaultSoundsIfNeeded());
    expect(legacyStore.getState().soundboard.sounds.some((s) => s.uuid === "default-sound-ping")).toBe(false);

    // Explicit restore adds only the missing default(s) without duplicating or removing user clips
    legacyStore.dispatch(restoreDefaultSounds());
    expect(legacyStore.getState().soundboard.sounds.some((s) => s.uuid === "default-sound-ping")).toBe(true);
    expect(legacyStore.getState().soundboard.sounds.filter((s) => s.uuid === "default-sound-ping")).toHaveLength(1);
    expect(legacyStore.getState().soundboard.sounds).toHaveLength(1 + DEFAULT_SOUNDBOARD_SOUNDS.length);
  });

  it("clears demo soundboard clips and keybindings while preserving real local clips on logout and continueOffline", () => {
    const store = configureStore({ reducer: rootReducer });
    const realSoundKey = generateSoundKey("local-1");
    const demoSoundKey = generateSoundKey("demo-sound-1");

    store.dispatch(enterDemoMode());
    store.dispatch(
      addSoundboardSound({
        uuid: "local-1",
        path: "C:/sounds/airhorn.wav",
        volume: 0.7,
      })
    );
    store.dispatch(
      setKeyMap({
        name: realSoundKey,
        sequence: "Ctrl+1",
        events: [],
      })
    );
    store.dispatch(
      setKeyMap({
        name: demoSoundKey,
        sequence: "Ctrl+2",
        events: [],
      })
    );
    store.dispatch(setPlaybackDevice("demo-vb-cable"));

    expect(store.getState().soundboard.sounds.some((s) => s.uuid === "local-1")).toBe(true);
    expect(store.getState().soundboard.sounds.some((s) => s.path.startsWith("demo://"))).toBe(true);

    store.dispatch(logoutUser());
    expect(store.getState().soundboard.sounds.map((s) => s.uuid)).toEqual(["local-1"]);
    expect(store.getState().soundboard.keyMap[realSoundKey]).toBeDefined();
    expect(store.getState().soundboard.keyMap[demoSoundKey]).toBeUndefined();
    expect(store.getState().soundboard.devices.some((d) => d.deviceId === "demo-vb-cable")).toBe(false);
    expect(store.getState().soundboard.playbackDevice).not.toBe("demo-vb-cable");

    store.dispatch(
      setPlaybackDevices([
        { deviceId: "default", label: "Default Output" },
        { deviceId: "demo-vb-cable", label: "CABLE Input (VB-Audio Virtual Cable)" },
      ])
    );
    store.dispatch(setPlaybackDevice("demo-vb-cable"));
    store.dispatch(enterDemoMode());
    store.dispatch(
      addSoundboardSound({
        uuid: "local-1",
        path: "C:/sounds/airhorn.wav",
        volume: 0.7,
      })
    );
    store.dispatch(
      setKeyMap({
        name: realSoundKey,
        sequence: "Ctrl+1",
        events: [],
      })
    );
    store.dispatch(
      setKeyMap({
        name: demoSoundKey,
        sequence: "Ctrl+2",
        events: [],
      })
    );

    store.dispatch(continueOffline());
    expect(store.getState().soundboard.sounds.map((s) => s.uuid)).toEqual(["local-1"]);
    expect(store.getState().soundboard.keyMap[realSoundKey]).toBeDefined();
    expect(store.getState().soundboard.keyMap[demoSoundKey]).toBeUndefined();
    expect(store.getState().soundboard.devices.some((d) => d.deviceId === "demo-vb-cable")).toBe(false);
    expect(store.getState().soundboard.playbackDevice).toBe("default");
  });

  it("resolves blank backend endpoints to build defaults and migrates legacy localhost URLs", () => {
    vi.stubEnv("VITE_AUTH_URL", "https://api.ducks.duhruh.dev");
    vi.stubEnv("VITE_GRAPH_URL", "https://api.ducks.duhruh.dev");

    expect(resolveAuthEndpoint("")).toBe("https://api.ducks.duhruh.dev");
    expect(resolveGraphEndpoint("   ")).toBe("https://api.ducks.duhruh.dev");
    expect(resolveAuthEndpoint("https://custom.example.com")).toBe(
      "https://custom.example.com"
    );

    const store = configureStore({ reducer: rootReducer });
    expect(store.getState().settings.ducks.endpoints.auth).toBe("");
    expect(store.getState().settings.ducks.endpoints.graph).toBe("");

    store.dispatch(setAuthEndpoint("https://custom-auth.example.com"));
    store.dispatch(setGraphEndpoint("https://custom-graph.example.com"));
    expect(store.getState().settings.ducks.endpoints.auth).toBe(
      "https://custom-auth.example.com"
    );
    store.dispatch(resetBackendEndpoints());
    expect(store.getState().settings.ducks.endpoints.auth).toBe("");
    expect(store.getState().settings.ducks.endpoints.graph).toBe("");

    const migrated = migratePersistedState({
      _persist: { version: 1, rehydrated: true },
      settings: {
        ducks: {
          endpoints: {
            audio: "127.0.0.1:50051",
            auth: "http://127.0.0.1:8081",
            graph: "https://selfhosted.example.com",
          },
        },
      },
    } as never) as unknown as {
      settings: { ducks: { endpoints: { audio: string; auth: string; graph: string } } };
    };

    expect(migrated.settings.ducks.endpoints).toEqual({
      audio: "127.0.0.1:50051",
      auth: "",
      graph: "https://selfhosted.example.com",
    });

    const migratedProdDefault = migratePersistedState({
      _persist: { version: 1, rehydrated: true },
      settings: {
        ducks: {
          endpoints: {
            audio: "127.0.0.1:50051",
            auth: "https://api.ducks.duhruh.dev",
            graph: "http://127.0.0.1:8081",
          },
        },
      },
    } as never) as unknown as {
      settings: { ducks: { endpoints: { audio: string; auth: string; graph: string } } };
    };

    expect(migratedProdDefault.settings.ducks.endpoints).toEqual({
      audio: "127.0.0.1:50051",
      auth: "",
      graph: "",
    });

    vi.unstubAllEnvs();
  });
});
