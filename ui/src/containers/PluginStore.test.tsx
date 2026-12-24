import { ThemeProvider } from "@mui/material/styles";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it, vi } from "vitest";
import rootReducer from "../reducers";
import configureServices from "../services/configureServices";
import configureTheme from "../theme";
import type { CatalogPlugin, DucksApi, InstalledPluginRecord } from "../types/ducksApi";
import PluginStore from "./PluginStore";

const SAMPLE_CATALOG: CatalogPlugin[] = [
  {
    slug: "acme/reverb",
    name: "Acme Reverb",
    author: "Acme DSP",
    version: "1.0.0",
    description: "Lush algorithmic hall reverb.",
    license: "mit",
    type: "effect",
    tags: ["Reverb", "Space"],
    url: "https://github.com/acme/reverb",
    image: "",
    date: "2026-10-01T00:00:00Z",
    changes: "",
    downloads: 5000,
    verified: true,
    installMethod: "archive",
    downloadUrl: "https://github.com/acme/reverb/releases/download/v1.0.0/AcmeReverb.zip",
    sha256: "abc",
    size: 4 * 1024 * 1024,
  },
  {
    slug: "acme/synth",
    name: "Acme Synth",
    author: "Acme DSP",
    version: "2.0.0",
    description: "Polyphonic FM synth.",
    license: "gpl-3.0",
    type: "instrument",
    tags: ["Synth"],
    url: "https://github.com/acme/synth",
    image: "",
    date: "2026-09-01T00:00:00Z",
    changes: "",
    downloads: 3000,
    verified: false,
    installMethod: "archive",
    downloadUrl: "https://github.com/acme/synth/releases/download/v2.0.0/AcmeSynth.zip",
    sha256: "def",
    size: 8 * 1024 * 1024,
  },
  {
    slug: "acme/installer-eq",
    name: "Installer EQ",
    author: "Acme DSP",
    version: "1.5.0",
    description: "Requires external installer.",
    license: "gpl-3.0",
    type: "effect",
    tags: ["EQ"],
    url: "https://github.com/acme/eq",
    image: "",
    date: "2026-08-01T00:00:00Z",
    changes: "",
    downloads: 1000,
    verified: false,
    installMethod: "external",
    downloadUrl: "https://github.com/acme/eq/releases/download/v1.5.0/setup.exe",
    sha256: "",
    size: 12 * 1024 * 1024,
  },
];

function setupMockApi(isEngineRunning = true) {
  let installed: Record<string, InstalledPluginRecord> = {};
  const listPluginsSpy = vi.fn(async () => ({ plugins: [] }));
  const installSpy = vi.fn(async (slug: string) => {
    const record: InstalledPluginRecord = {
      slug,
      name: "Acme Reverb",
      version: "1.0.0",
      installedAt: "2026-12-24T00:00:00Z",
      installDir: `C:\\Users\\Test\\AppData\\Local\\Programs\\Common\\VST3\\Ducks\\${slug.replace("/", "__")}`,
      bundlePaths: [],
    };
    installed = { ...installed, [slug]: record };
    return record;
  });
  const uninstallSpy = vi.fn(async (slug: string) => {
    const next = { ...installed };
    delete next[slug];
    installed = next;
    return installed;
  });

  window.ducksApi = {
    platform: { getPlatform: () => "win32" },
    window: {
      close: vi.fn(),
      minimize: vi.fn(),
      maximize: vi.fn(async () => ({ state: "maximized" as const })),
      getPosition: () => [0, 0],
      onMaximized: () => () => {},
      onRestored: () => () => {},
    },
    audio: {
      initialize: vi.fn(async () => ({ ok: true })),
      call: vi.fn(async (rpc: string, request?: unknown) => {
        if (rpc === "ListPlugins") {
          void request;
          const res = await listPluginsSpy();
          return { error: null, response: res };
        }
        return { error: null, response: {} };
      }) as DucksApi["audio"]["call"],
      startStream: () => () => {},
    },
    process: {
      start: vi.fn(),
      kill: vi.fn(),
      isRunning: () => false,
      onStdout: () => () => {},
      onStderr: () => () => {},
      onExit: () => () => {},
    },
    keybinding: {
      register: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      onEvent: () => () => {},
    },
    pluginStore: {
      fetchCatalog: vi.fn(async () => ({
        plugins: SAMPLE_CATALOG,
        installed,
        fetchedAt: Date.now(),
        fromCache: false,
        managedDir: "C:\\Users\\Test\\AppData\\Local\\Programs\\Common\\VST3\\Ducks",
      })),
      getInstalled: vi.fn(async () => installed),
      install: installSpy,
      uninstall: uninstallSpy,
      openPluginsFolder: vi.fn(async () => ""),
      openExternal: vi.fn(async () => ({ ok: true })),
      onProgress: () => () => {},
    },
  };

  const customServices = configureServices({
    auth: { endpoint: "http://127.0.0.1:8081", token: "" },
    graph: { endpoint: "http://127.0.0.1:8081", token: "" },
    keybindings: {},
  });

  const store = configureStore({
    reducer: rootReducer,
    middleware: (g) =>
      g({
        serializableCheck: false,
        thunk: { extraArgument: { services: customServices } },
      }),
    preloadedState: {
      ducks: {
        isRunning: isEngineRunning,
        isStarted: isEngineRunning,
        audioDevices: [],
        currentAudioDevice: { name: "Default", type: "ASIO" },
      },
    } as never,
  });

  const view = render(
    <Provider store={store}>
      <ThemeProvider theme={configureTheme()}>
        <PluginStore />
      </ThemeProvider>
    </Provider>
  );

  return { view, store, installSpy, uninstallSpy, listPluginsSpy };
}

afterEach(() => {
  delete window.ducksApi;
});

describe("PluginStore", () => {
  it("filters by category and 1-click toggle and handles install/uninstall with rescan", async () => {
    const { installSpy, uninstallSpy } = setupMockApi(true);

    // Defaults to Effects + 1-Click Installs Only
    expect(await screen.findByText("Acme Reverb")).toBeInTheDocument();
    expect(screen.queryByText("Acme Synth")).not.toBeInTheDocument();
    expect(screen.queryByText("Installer EQ")).not.toBeInTheDocument();

    // Turning off 1-Click Installs Only reveals external installer plugins
    fireEvent.click(screen.getByTestId("plugin-store-one-click-toggle"));
    expect(screen.getByText("Installer EQ")).toBeInTheDocument();

    // Switching to Instruments shows Acme Synth
    fireEvent.click(screen.getByTestId("plugin-store-category-instrument"));
    expect(screen.getByText("Acme Synth")).toBeInTheDocument();
    expect(screen.queryByText("Acme Reverb")).not.toBeInTheDocument();

    // Switch back to Effects and install Acme Reverb
    fireEvent.click(screen.getByTestId("plugin-store-category-effect"));
    fireEvent.click(screen.getByTestId("install-button-acme/reverb"));

    await waitFor(() => {
      expect(installSpy).toHaveBeenCalledWith("acme/reverb");
    });
    expect(await screen.findByTestId("uninstall-button-acme/reverb")).toBeInTheDocument();
    expect(window.ducksApi?.audio.call).toHaveBeenCalledWith("ListPlugins", {
      forceRescan: true,
    });

    // Uninstall Acme Reverb
    fireEvent.click(screen.getByTestId("uninstall-button-acme/reverb"));
    await waitFor(() => {
      expect(uninstallSpy).toHaveBeenCalledWith("acme/reverb");
    });
    expect(await screen.findByTestId("install-button-acme/reverb")).toBeInTheDocument();
  });
});
