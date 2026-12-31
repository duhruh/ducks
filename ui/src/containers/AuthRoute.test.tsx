import { configureStore } from "@reduxjs/toolkit";
import { render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import rootReducer from "../reducers";
import AuthRoute from "./AuthRoute";

function makeJwt(expSeconds: number): string {
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = btoa(JSON.stringify({ exp: expSeconds }));
  return `${header}.${payload}.sig`;
}

function renderAuthRoute(preloadedAuth: Partial<ReturnType<typeof rootReducer>["auth"]>) {
  const store = configureStore({
    reducer: rootReducer,
    preloadedState: {
      auth: {
        email: "",
        token: "",
        user: {},
        isLoggedIn: false,
        isOffline: false,
        isDemo: false,
        isUpdating: false,
        error: null,
        ...preloadedAuth,
      },
    } as never,
  });

  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/login" element={<div data-testid="login-page">Login</div>} />
          <Route
            path="/dashboard"
            element={
              <AuthRoute>
                <div data-testid="protected">Protected</div>
              </AuthRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

  return store;
}

describe("AuthRoute", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders protected children in offline/local mode without redirecting", () => {
    vi.stubEnv("VITE_ENABLE_CLOUD_ACCOUNTS", "true");
    renderAuthRoute({
      isLoggedIn: true,
      isOffline: true,
      token: "",
      user: { username: "Local User" },
    });

    expect(screen.getByTestId("protected")).toBeInTheDocument();
  });

  it("logs out when a local JWT is expired", async () => {
    vi.stubEnv("VITE_ENABLE_CLOUD_ACCOUNTS", "true");
    const expired = makeJwt(Math.floor(Date.now() / 1000) - 60);
    const store = renderAuthRoute({
      isLoggedIn: true,
      isOffline: false,
      authProvider: "local",
      token: expired,
    });

    await waitFor(() => {
      expect(store.getState().auth.isLoggedIn).toBe(false);
    });
    expect(await screen.findByTestId("login-page")).toBeInTheDocument();
  });

  it("does not force logout when a persisted Firebase ID token is expired", async () => {
    vi.stubEnv("VITE_ENABLE_CLOUD_ACCOUNTS", "true");
    const expired = makeJwt(Math.floor(Date.now() / 1000) - 60);
    const store = renderAuthRoute({
      isLoggedIn: true,
      isOffline: false,
      authProvider: "firebase",
      token: expired,
    });

    expect(screen.getByTestId("protected")).toBeInTheDocument();
    expect(store.getState().auth.isLoggedIn).toBe(true);
  });
});
