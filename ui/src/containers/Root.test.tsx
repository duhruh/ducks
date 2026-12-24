import { ThemeProvider } from "@mui/material/styles";
import { configureStore } from "@reduxjs/toolkit";
import { render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import rootReducer from "../reducers";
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

  it("hides network tab and logout button and redirects /settings/network when disabled", async () => {
    vi.stubEnv("VITE_ENABLE_CLOUD_ACCOUNTS", "false");
    renderRoot(["/settings/ducks"]);

    expect(await screen.findByTestId("ducks-settings")).toBeInTheDocument();
    expect(screen.getByTestId("audio-settings")).toBeInTheDocument();
    expect(screen.queryByTestId("network-settings")).not.toBeInTheDocument();
    expect(screen.queryByTestId("logout-settings")).not.toBeInTheDocument();

    renderRoot(["/settings/network"]);
    expect(await screen.findAllByTestId("ducks-settings")).not.toHaveLength(0);
    expect(screen.queryByText("Backend & Network")).not.toBeInTheDocument();
  });

  it("shows login gate and cloud UI when VITE_ENABLE_CLOUD_ACCOUNTS is true", async () => {
    vi.stubEnv("VITE_ENABLE_CLOUD_ACCOUNTS", "true");
    const { unmount } = renderRoot(["/"]);

    expect(await screen.findByTestId("login-register")).toBeInTheDocument();
    unmount();

    renderRoot(["/settings/ducks"], {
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
    expect(screen.getByTestId("network-settings")).toBeInTheDocument();
    expect(screen.getByTestId("logout-settings")).toBeInTheDocument();
  });
});
