import { ThemeProvider } from "@mui/material/styles";
import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import rootReducer from "../reducers";
import { upsertHotkeyMapping } from "../reducers/midi";
import configureServices from "../services/configureServices";
import configureTheme from "../theme";
import Root from "./Root";

vi.mock("../components/SpectrumAnalyzer", () => ({
  default: () => <div data-testid="spectrum-analyzer" />,
}));

function renderRoot(
  initialEntries: string[] = ["/"],
  preloadedState?: Partial<ReturnType<typeof rootReducer>>
) {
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
    preloadedState: preloadedState as never,
  });

  const view = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={initialEntries}>
        <ThemeProvider theme={configureTheme()}>
          <Root />
        </ThemeProvider>
      </MemoryRouter>
    </Provider>
  );

  return { store, ...view };
}

describe("Root cloud feature gating", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("launches straight into local mode with cloud UI hidden by default", async () => {
    vi.stubEnv("VITE_ENABLE_CLOUD_ACCOUNTS", "");
    const { store } = renderRoot(["/"]);

    expect(await screen.findByText("Audio Decks")).toBeInTheDocument();
    expect(screen.queryByTestId("login-register")).not.toBeInTheDocument();

    await waitFor(() => {
      expect(store.getState().auth.isLoggedIn).toBe(true);
      expect(store.getState().auth.isOffline).toBe(true);
      expect(store.getState().auth.isDemo).toBe(false);
    });

    expect(screen.getByRole("link", { name: "list" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "create" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "soundBoard" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "plugins" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "settings" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "search" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "account" })).not.toBeInTheDocument();

    expect(screen.getByTestId("topbar")).toHaveTextContent("STANDBY");
    expect(screen.getByTestId("topbar")).not.toHaveTextContent("OFFLINE");
    expect(screen.getByTestId("topbar")).not.toHaveTextContent("DEMO MODE");
  });

  it("redirects /login, /search, and /account to dashboard when cloud accounts are disabled", async () => {
    vi.stubEnv("VITE_ENABLE_CLOUD_ACCOUNTS", "false");

    for (const path of ["/login", "/search", "/account"]) {
      const { unmount } = renderRoot([path]);
      expect(await screen.findByText("Audio Decks")).toBeInTheDocument();
      unmount();
    }
  });

  it("hides developer tab, network tab, and auth button and redirects /settings/network when disabled", async () => {
    vi.stubEnv("VITE_ENABLE_CLOUD_ACCOUNTS", "false");
    const first = renderRoot(["/settings/general"]);

    expect(await screen.findByTestId("general-settings")).toBeInTheDocument();
    expect(screen.getByTestId("audio-settings")).toBeInTheDocument();
    expect(screen.queryByTestId("developer-settings")).not.toBeInTheDocument();
    expect(screen.queryByTestId("network-settings")).not.toBeInTheDocument();
    expect(screen.queryByTestId("logout-settings")).not.toBeInTheDocument();
    first.unmount();

    renderRoot(["/settings/network"]);
    expect(await screen.findByTestId("system-startup-card")).toBeInTheDocument();
    expect(screen.queryByText("Backend & Network")).not.toBeInTheDocument();
  });

  it("shows login gate and cloud UI when VITE_ENABLE_CLOUD_ACCOUNTS is true, keeping Backend & Network inside Developer Mode", async () => {
    vi.stubEnv("VITE_ENABLE_CLOUD_ACCOUNTS", "true");
    const loginView = renderRoot(["/"]);

    expect(await screen.findByTestId("login-register")).toBeInTheDocument();
    loginView.unmount();

    const offlineView = renderRoot(["/settings/general"], {
      auth: {
        email: "dev@ducks.audio",
        token: "",
        user: { username: "Dev" },
        isLoggedIn: true,
        isOffline: true,
        isDemo: false,
        isUpdating: false,
        error: null,
      },
    });

    expect(await screen.findByRole("link", { name: "search" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "account" })).toBeInTheDocument();
    expect(screen.queryByTestId("network-settings")).not.toBeInTheDocument();
    expect(screen.queryByTestId("developer-settings")).not.toBeInTheDocument();
    expect(screen.getByTestId("logout-settings")).toHaveTextContent("Sign In");
    offlineView.unmount();

    const futureJwtPayload = btoa(
      JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })
    )
      .replace(/=+$/, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
    const validFutureJwt = `eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.${futureJwtPayload}.sig`;

    renderRoot(["/settings/developer"], {
      auth: {
        email: "dev@ducks.audio",
        token: validFutureJwt,
        user: { username: "Dev" },
        isLoggedIn: true,
        isOffline: false,
        isDemo: false,
        isUpdating: false,
        error: null,
      },
      settings: {
        ducks: {
          exe: "",
          configPath: "",
          autoStartEngine: true,
          onboardingCompleted: true,
          launchAtStartup: false,
          startMinimized: false,
          developerMode: true,
          logs: [],
          endpoints: {
            audio: "127.0.0.1:50051",
            auth: "",
            graph: "",
          },
        },
        auth: {
          refreshBeforeTokenExpire: 60_000,
        },
      },
    });

    expect(await screen.findByTestId("developer-settings")).toBeInTheDocument();
    expect(screen.getByTestId("backend-network-card")).toBeInTheDocument();
    expect(screen.getByTestId("logout-settings")).toHaveTextContent("Logout");
  });

  it("executes Toggle and Hold keyboard hotkeys, ignores single keys in inputs, and opens Controls from Settings", async () => {
    vi.stubEnv("VITE_ENABLE_CLOUD_ACCOUNTS", "");
    const { store } = renderRoot(["/settings/general"]);

    // Settings replaces buried Global Voice Hotkeys card with shortcut to Controls & Hotkeys
    expect(await screen.findByTestId("settings-controls-card")).toBeInTheDocument();
    expect(screen.queryByTestId("global-hotkeys-card")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("settings-open-controls"));
    expect(await screen.findByTestId("global-midi-panel")).toBeInTheDocument();

    // Bind Ctrl+Shift+M (Toggle) to Mic 1 mute
    act(() => {
      store.dispatch(
        upsertHotkeyMapping({
          id: "strip:strip-mic:mute",
          binding: {
            name: "Mic 1 · Mute",
            sequence: "Control+Shift+m",
            events: [
              {
                key: "Control",
                code: "ControlLeft",
                altKey: false,
                ctrlKey: true,
                metaKey: false,
                shiftKey: false,
                charCode: 0,
                keyCode: 17,
                which: 17,
              },
              {
                key: "Shift",
                code: "ShiftLeft",
                altKey: false,
                ctrlKey: true,
                metaKey: false,
                shiftKey: true,
                charCode: 0,
                keyCode: 16,
                which: 16,
              },
              {
                key: "m",
                code: "KeyM",
                altKey: false,
                ctrlKey: true,
                metaKey: false,
                shiftKey: true,
                charCode: 0,
                keyCode: 77,
                which: 77,
              },
            ],
          },
          target: { kind: "mixer.strip.mute", stripId: "strip-mic", label: "Mic 1 · Mute" },
          triggerMode: "toggle",
          invert: false,
          enabled: true,
        })
      );
    });

    expect(store.getState().mixer.strips[0].muted).toBe(false);
    fireEvent.keyDown(window, {
      key: "m",
      code: "KeyM",
      ctrlKey: true,
      shiftKey: true,
    });
    expect(store.getState().mixer.strips[0].muted).toBe(true);

    // Switch to Hold mode with single key 'k' and verify input guard + keyup release
    act(() => {
      store.dispatch(
        upsertHotkeyMapping({
          id: "strip:strip-mic:mute",
          binding: {
            name: "Mic 1 · Mute",
            sequence: "k",
            events: [
              {
                key: "k",
                code: "KeyK",
                altKey: false,
                ctrlKey: false,
                metaKey: false,
                shiftKey: false,
                charCode: 0,
                keyCode: 75,
                which: 75,
              },
            ],
          },
          target: { kind: "mixer.strip.mute", stripId: "strip-mic", label: "Mic 1 · Mute" },
          triggerMode: "hold",
          invert: false,
          enabled: true,
        })
      );
    });

    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    fireEvent.keyDown(input, { key: "k", code: "KeyK" });
    expect(store.getState().mixer.strips[0].muted).toBe(true); // unchanged because input focused
    document.body.removeChild(input);

    // Use a separate strip/delay to avoid 80ms dedup window from the toggle press above
    vi.useFakeTimers();
    vi.advanceTimersByTime(120);
    fireEvent.keyDown(window, { key: "k", code: "KeyK" });
    expect(store.getState().mixer.strips[0].muted).toBe(true);
    fireEvent.keyUp(window, { key: "k", code: "KeyK" });
    expect(store.getState().mixer.strips[0].muted).toBe(false);
    vi.useRealTimers();
  });
});
