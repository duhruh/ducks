import { render, screen } from "@testing-library/react";
import jwt from "jsonwebtoken";
import { act } from "react-dom/test-utils";
import { isDevelopmentEnv } from "../core/utils";
import configureServices from "../services/configureServices";
import configureStore, { history } from "../store";
import { Harness } from "../testing";
import Root from "./Root";

jest.mock("../core/utils", () => ({
  ...jest.requireActual("../core/utils"),
  isDevelopmentEnv: jest.fn(),
}));

describe("Root", () => {
  test("renders", async () => {
    const { store, persistor } = configureStore({});

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          history={history}
          extraProps={{ routerProps: { initialEntries: ["/dashboard"] } }}
        >
          <Root data-testid="root" />
        </Harness>
      );
    });

    expect(await screen.findByTestId("root")).toBeInTheDocument();
    expect(await screen.findByTestId("topbar")).toBeInTheDocument();
  });

  test("window maximized", async () => {
    const { store, persistor } = configureStore({
      window: {
        isMaximized: false,
      },
    });

    let services = configureServices({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });

    await act(async () => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          history={history}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/dashboard"] } }}
        >
          <Root data-testid="root" />
        </Harness>
      );
    });

    await act(async () => {
      services.window.callbacks.onMaximized();
    });

    expect(store.getState().window.isMaximized).toBeTruthy();
  });

  test("window restore", async () => {
    const { store, persistor } = configureStore({
      window: {
        isMaximized: true,
      },
    });

    let services = configureServices({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });

    await act(async () => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          history={history}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/dashboard"] } }}
        >
          <Root data-testid="root" />
        </Harness>
      );
    });

    await act(async () => {
      services.window.callbacks.onRestored();
    });

    expect(store.getState().window.isMaximized).toBeFalsy();
  });

  test("redners with sidebar", async () => {
    const { store, persistor } = configureStore({
      auth: {
        token: jwt.sign({ user: "1" }, "secret", { expiresIn: "1h" }),
        isLoggedIn: true,
      },
    });

    act(() => {
      render(
        <Harness store={store} persistor={persistor}>
          <Root data-testid="root" />
        </Harness>
      );
    });

    expect(await screen.findByTestId("root")).toBeInTheDocument();
    expect(await screen.findByTestId("topbar")).toBeInTheDocument();
    expect(await screen.findByTestId("sidebar")).toBeInTheDocument();
  });

  test("should display debug window", async () => {
    const { store, persistor } = configureStore({
      auth: {
        token: jwt.sign({ user: "1" }, "secret", { expiresIn: "1h" }),
        isLoggedIn: true,
      },
    });

    isDevelopmentEnv.mockReturnValue(true);

    act(() => {
      render(
        <Harness store={store} persistor={persistor}>
          <Root data-testid="root" />
        </Harness>
      );
    });

    const debugWindow = await screen.findByTestId("debug-window");

    expect(debugWindow).toBeInTheDocument();
  });
});
