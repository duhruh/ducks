import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import configureServices from "../services/configureServices";
import configureStore, { history } from "../store";
import configureTheme from "../theme";
import Boiler from "./Boiler";

describe("Boiler", () => {
  test("renders", async () => {
    const { store, persistor } = configureStore({});

    const theme = configureTheme();
    const services = configureServices({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });

    render(
      <Boiler
        store={store}
        persistor={persistor}
        history={history}
        services={services}
        theme={theme}
        router={MemoryRouter}
      >
        <div data-testid="no"></div>
      </Boiler>
    );
    expect(await screen.findByTestId("no")).toBeVisible();
  });

  test("renders test router", async () => {
    const { store, persistor } = configureStore({});

    const theme = configureTheme();
    const services = configureServices({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });

    render(
      <Boiler
        store={store}
        persistor={persistor}
        history={history}
        services={services}
        theme={theme}
        router={MemoryRouter}
        testing
      >
        <div data-testid="no"></div>
      </Boiler>
    );
    expect(await screen.findByTestId("no")).toBeVisible();
  });
});
