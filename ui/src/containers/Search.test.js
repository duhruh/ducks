import { render, screen } from "@testing-library/react";
import configureServices from "../services/configureServices";
import configureStore, { history } from "../store";
import configureTheme from "../theme";
import Boiler from "./Boiler";
import Search from "./Search";
const getInitdata = (init = {}) => {
  const { store, persistor } = configureStore(init);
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

  return {
    store,
    persistor,
    services,
    theme,
  };
};
describe("Search", () => {
  const { store, persistor, services, theme } = getInitdata();

  test("renders loading", async () => {
    render(
      <Boiler
        store={store}
        persistor={persistor}
        history={history}
        services={services}
        theme={theme}
      >
        <Search />
      </Boiler>
    );
    // const linkElement = screen.getByText(/learn react/i);
    expect(await screen.findByTestId("loading")).toHaveTextContent(
      "Loading..."
    );
    // expect(linkElement).toBeInTheDocument();
  });

  test("renders graph list", async () => {
    const { store, persistor, services, theme } = getInitdata({
      search: {
        graphs: [
          {
            graph: {
              name: "foo",
              owner: "123",
              nodes: [],
              connections: [],
            },
          },
        ],
      },
    });
    render(
      <Boiler
        store={store}
        persistor={persistor}
        history={history}
        services={services}
        theme={theme}
      >
        <Search />
      </Boiler>
    );

    expect(await screen.findByTestId("graph-list")).toBeInTheDocument();
  });
});
