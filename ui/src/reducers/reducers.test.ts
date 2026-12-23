import { configureStore } from "@reduxjs/toolkit";
import { describe, expect, it, vi } from "vitest";
import rootReducer from "./index";
import {
  continueOffline,
  logoutUser,
  setAuthIsUpdatingToken,
  setAuthUserToken,
} from "./auth";
import { createAndEnable } from "./dashboard";
import { dismissGraphMessage, addGraphMessage, updateOwnedGraph } from "./graph";
import { updatePlugin } from "./plugins";
import { addDucksLog, clearDucksLogs } from "./settings";
import { addSoundboardSound, deleteSoundboardSound, setSoundVolume } from "./soundboard";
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
    expect(store.getState().auth.isLoggedIn).toBe(true);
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

    store.dispatch(addSoundboardSound({ uuid: "s1", path: "a.wav", volume: 0.5 }));
    store.dispatch(setSoundVolume({ uuid: "s1", volume: 0.9 }));
    expect(store.getState().soundboard.sounds[0].volume).toBe(0.9);
    store.dispatch(deleteSoundboardSound("s1"));
    expect(store.getState().soundboard.sounds).toHaveLength(0);
  });
});
