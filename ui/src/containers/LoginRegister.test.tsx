import { ThemeProvider } from "@mui/material/styles";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import rootReducer from "../reducers";
import configureServices from "../services/configureServices";
import configureTheme from "../theme";
import LoginRegister from "./LoginRegister";

const DashboardStub = () => <div data-testid="dashboard">Dashboard</div>;

function renderLogin(
  preloadedState?: Partial<ReturnType<typeof rootReducer>>,
  customServices = configureServices({
    auth: { endpoint: "http://localhost:8080", token: "" },
    graph: { endpoint: "http://localhost:8080", token: "" },
    keybindings: {},
  })
) {
  const store = configureStore({
    reducer: rootReducer,
    middleware: (g) =>
      g({ serializableCheck: false, thunk: { extraArgument: { services: customServices } } }),
    preloadedState: preloadedState as never,
  });

  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/login"]}>
        <ThemeProvider theme={configureTheme()}>
          <Routes>
            <Route path="/dashboard" element={<DashboardStub />} />
            <Route path="/login" element={<LoginRegister />} />
          </Routes>
        </ThemeProvider>
      </MemoryRouter>
    </Provider>
  );

  return { store, services: customServices };
}

describe("LoginRegister", () => {
  it("renders login form", () => {
    renderLogin();
    expect(screen.getByTestId("login-register")).toBeInTheDocument();
  });

  it("redirects to dashboard if already logged in", async () => {
    renderLogin({
      auth: {
        email: "a@b.com",
        token: "tok",
        user: {},
        isLoggedIn: true,
        isOffline: false,
        isDemo: false,
        isUpdating: false,
        error: null,
      },
    });
    expect(await screen.findByTestId("dashboard")).toBeInTheDocument();
  });

  it("switches between login and register forms", () => {
    renderLogin();
    expect(screen.getByTestId("login-register-text")).toHaveTextContent("Login");
    fireEvent.click(screen.getByTestId("login-register-switch-button"));
    expect(screen.getByTestId("login-register-text")).toHaveTextContent("Register");
    expect(screen.getByTestId("username-textbox")).toBeInTheDocument();
  });

  it("logs in a user and updates graph access token", async () => {
    const services = configureServices({
      auth: { endpoint: "http://localhost:8080", token: "" },
      graph: { endpoint: "http://localhost:8080", token: "" },
      keybindings: {},
    });
    services.auth.loginUser = vi
      .fn()
      .mockResolvedValue({ accessToken: { token: "new-jwt" } });
    const setTokenSpy = vi.spyOn(services.graph, "setAccessToken");

    renderLogin(undefined, services);

    fireEvent.change(screen.getByTestId("email-textbox"), {
      target: { value: "foo@example.com" },
    });
    fireEvent.change(screen.getByTestId("password-textbox"), {
      target: { value: "secret" },
    });
    fireEvent.submit(screen.getByTestId("login-register-form"));

    await waitFor(() => {
      expect(services.auth.loginUser).toHaveBeenCalledTimes(1);
      expect(setTokenSpy).toHaveBeenCalledWith("new-jwt");
    });
    expect(await screen.findByTestId("dashboard")).toBeInTheDocument();
  });

  it("allows continuing offline in local mode without calling backend", async () => {
    const services = configureServices({
      auth: { endpoint: "http://localhost:8081", token: "" },
      graph: { endpoint: "http://localhost:8081", token: "" },
      keybindings: {},
    });
    const loginSpy = vi.spyOn(services.auth, "loginUser");
    const { store } = renderLogin(undefined, services);

    fireEvent.click(screen.getByTestId("continue-offline-button"));

    expect(await screen.findByTestId("dashboard")).toBeInTheDocument();
    expect(store.getState().auth.isLoggedIn).toBe(true);
    expect(store.getState().auth.isOffline).toBe(true);
    expect(store.getState().auth.isDemo).toBe(false);
    expect(store.getState().auth.user.username).toBe("Local User");
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it("enters demo mode and navigates to dashboard without calling backend", async () => {
    const services = configureServices({
      auth: { endpoint: "http://localhost:8081", token: "" },
      graph: { endpoint: "http://localhost:8081", token: "" },
      keybindings: {},
    });
    const loginSpy = vi.spyOn(services.auth, "loginUser");
    const { store } = renderLogin(undefined, services);

    fireEvent.click(screen.getByTestId("demo-account-button"));

    expect(await screen.findByTestId("dashboard")).toBeInTheDocument();
    expect(store.getState().auth.isLoggedIn).toBe(true);
    expect(store.getState().auth.isOffline).toBe(true);
    expect(store.getState().auth.isDemo).toBe(true);
    expect(store.getState().auth.user.username).toBe("DJ Quack");
    expect(store.getState().dashboard.graphs.length).toBeGreaterThanOrEqual(4);
    expect(store.getState().search.graphs.length).toBeGreaterThanOrEqual(6);
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it("shows MFA code verification form when mfaRequired is set", async () => {
    renderLogin({
      auth: {
        email: "mfa@example.com",
        token: "",
        user: {},
        isLoggedIn: false,
        isOffline: false,
        isDemo: false,
        isUpdating: false,
        error: null,
        mfaRequired: true,
        mfaHints: [{ uid: "hint-1", displayName: "Authenticator", factorId: "totp" }],
      },
    });

    expect(screen.getByTestId("login-register-text")).toHaveTextContent(
      "Two-Factor Verification"
    );
    expect(screen.getByTestId("mfa-code-textbox")).toBeInTheDocument();
    expect(screen.getByTestId("mfa-cancel-button")).toBeInTheDocument();
  });
});
