import { fireEvent, render, screen } from "@testing-library/react";
import configureServices from "../services/configureServices";
import configureStore, { history } from "../store";
import brock from "../testing/brock.mp3";
import configureTheme from "../theme";
import Boiler from "./Boiler";
import Soundboard from "./Soundboard";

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

describe("Soundboard", () => {
  const { store, persistor, services, theme } = getInitdata({
    soundboard: {
      playbackDevice: "default",
      keyMap: {},
      devices: [
        {
          label: "default",
          deviceId: "default",
        },
      ],
      sounds: [],
    },
  });
  test("renders", async () => {
    render(
      <Boiler
        store={store}
        persistor={persistor}
        history={history}
        services={services}
        theme={theme}
      >
        <Soundboard />
      </Boiler>
    );
    expect(
      await screen.findByTestId("output-device-selector")
    ).toBeInTheDocument();
  });

  test("uploads a file", async () => {
    render(
      <Boiler
        store={store}
        persistor={persistor}
        history={history}
        services={services}
        theme={theme}
      >
        <Soundboard />
      </Boiler>
    );
    // window.URL.createObjectURL = jest.fn().mockImplementation(() => "url");
    const inputEl = screen.getByTestId("drop-input");
    const blob = new Blob([brock]);
    const file = new File([blob], "brock.mp3", {
      type: "application/json",
    });
    Object.defineProperty(inputEl, "files", {
      value: [file],
    });
    fireEvent.drop(inputEl);
    expect(await screen.findByText("brock.mp3")).toBeInTheDocument();
  });

  // test("")
});
