import { ThemeProvider } from "@mui/system";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { v4 as uuid } from "uuid";
import configureStore from "../../store";
import configureTheme from "../../theme";
import PluginNode from "./PluginNode";

const theme = configureTheme();
describe("PluginNode", () => {
  test("renders", async () => {
    const { store, persistor } = configureStore({});
    const id = uuid();
    const isNodePortConnected = jest.fn();
    isNodePortConnected.mockReturnValue(false);
    const data = {
      isCurrentGraphRunning: jest.fn(),
      isNodePortConnected: isNodePortConnected,
      isConnectionValid: jest.fn(),
      onConnect: jest.fn(),
      instance: {
        descriptiveName: "my plugin",
        version: "v1.0.0",
      },
      ports: [
        // { type: "source", id: "0" },
        // { type: "target", id: "1" },
      ],
    };
    const isConnectable = true;

    render(
      <Provider store={store}>
        <ThemeProvider theme={theme}>
          <PluginNode id={id} data={data} isConnectable={isConnectable} />
        </ThemeProvider>
      </Provider>
    );
    // });

    expect(
      await screen.findByTestId("draggable-node-" + id)
    ).toBeInTheDocument();
    persistor.purge();
  });
});
