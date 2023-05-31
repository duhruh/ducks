import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "react-dom/test-utils";
import configureServices from "../services/configureServices";
import configureStore from "../store";
import { Harness } from "../testing";
import configureTheme from "../theme";
import Settings from "./Settings";

describe("Settings", () => {
  test("render tabs", async () => {
    act(() => {
      render(
        <Harness
          extraProps={{ routerProps: { initialEntries: ["/settings"] } }}
        >
          <Settings />
        </Harness>
      );
    });
    expect(await screen.findByTestId("audio-settings")).toBeVisible();
    expect(await screen.findByTestId("ducks-settings")).toBeVisible();
    expect(await screen.findByTestId("logout-settings")).toBeVisible();
  });

  test("sets audio device and graph on initialize", async () => {
    const currentAudioDevice = {
      type: "something",
      name: "my cool something mic",
      bufferSize: 0,
      sampleRate: 0,
    };
    const { store, persistor } = configureStore({
      ducks: {
        currentAudioDevice: currentAudioDevice,
      },
      dashboard: {
        currentlyRunning: "running",
        graphs: [
          {
            id: "running",
          },
        ],
      },
    });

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

    const mockSetAudioDevice = jest.fn();
    const mockCurrentAudioDevice = jest.fn();
    const mockCreateGraph = jest.fn();
    const mockEnableGraph = jest.fn();
    mockCurrentAudioDevice.mockResolvedValue({
      device: {
        type: "something",
        io: "INPUT",
        name: "my cool something mic",
        bufferSize: 0,
        sampleRate: 0,
      },
    });
    services.audio.SetAudioDevice = mockSetAudioDevice;
    services.audio.CurrentAudioDevice = mockCurrentAudioDevice;
    services.audio.CreateGraph = mockCreateGraph;
    services.audio.EnableGraph = mockEnableGraph;

    // const comp = Servi
    await act(async () => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          theme={theme}
          services={services}
          extraProps={{
            routerProps: { initialEntries: ["/settings"] },
          }}
        >
          <Settings />
        </Harness>
      );
    });

    await act(async () => {
      // trigger the running callback
      services.processRunner.runningCb();
    });

    expect(mockSetAudioDevice).toHaveBeenCalled();
    expect(mockCurrentAudioDevice).toHaveBeenCalled();
    expect(mockCreateGraph).toHaveBeenCalled();
    expect(mockEnableGraph).toHaveBeenCalled();
  });

  test("try set audio device one not selected", async () => {
    const currentAudioDevice = {
      type: "something",
      name: "my cool something mic",
      bufferSize: 0,
      sampleRate: 0,
    };
    const { store, persistor } = configureStore({
      ducks: {
        currentAudioDevice: { name: "", type: "" },
      },
      dashboard: {
        currentlyRunning: "running",
        graphs: [
          {
            id: "running",
          },
        ],
      },
    });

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

    const mockSetAudioDevice = jest.fn();
    const mockCurrentAudioDevice = jest.fn();
    const mockCreateGraph = jest.fn();
    const mockEnableGraph = jest.fn();
    mockCurrentAudioDevice.mockResolvedValue({
      device: {
        type: "something",
        io: "INPUT",
        name: "my cool something mic",
        bufferSize: 0,
        sampleRate: 0,
      },
    });
    services.audio.SetAudioDevice = mockSetAudioDevice;
    services.audio.CurrentAudioDevice = mockCurrentAudioDevice;
    services.audio.CreateGraph = mockCreateGraph;
    services.audio.EnableGraph = mockEnableGraph;

    // const comp = Servi
    await act(async () => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          theme={theme}
          services={services}
          extraProps={{
            routerProps: { initialEntries: ["/settings"] },
          }}
        >
          <Settings />
        </Harness>
      );
    });

    await act(async () => {
      // trigger the running callback
      services.processRunner.runningCb();
    });

    expect(mockSetAudioDevice).not.toHaveBeenCalled();
    expect(mockCurrentAudioDevice).not.toHaveBeenCalled();
    expect(mockCreateGraph).not.toHaveBeenCalled();
    expect(mockEnableGraph).not.toHaveBeenCalled();
  });

  test("try set audio device and graph, no graph selected", async () => {
    const currentAudioDevice = {
      type: "something",
      name: "my cool something mic",
      bufferSize: 0,
      sampleRate: 0,
    };
    const { store, persistor } = configureStore({
      ducks: {
        currentAudioDevice: currentAudioDevice,
      },
      dashboard: {
        currentlyRunning: "",
        graphs: [
          {
            id: "running",
          },
        ],
      },
    });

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

    const mockSetAudioDevice = jest.fn();
    const mockCurrentAudioDevice = jest.fn();
    const mockCreateGraph = jest.fn();
    const mockEnableGraph = jest.fn();
    mockCurrentAudioDevice.mockResolvedValue({
      device: {
        type: "something",
        io: "INPUT",
        name: "my cool something mic",
        bufferSize: 0,
        sampleRate: 0,
      },
    });
    services.audio.SetAudioDevice = mockSetAudioDevice;
    services.audio.CurrentAudioDevice = mockCurrentAudioDevice;
    services.audio.CreateGraph = mockCreateGraph;
    services.audio.EnableGraph = mockEnableGraph;

    // const comp = Servi
    await act(async () => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          theme={theme}
          services={services}
          extraProps={{
            routerProps: { initialEntries: ["/settings"] },
          }}
        >
          <Settings />
        </Harness>
      );
    });

    await act(async () => {
      // trigger the running callback
      services.processRunner.runningCb();
    });

    expect(mockSetAudioDevice).toHaveBeenCalled();
    expect(mockCurrentAudioDevice).toHaveBeenCalled();
    expect(mockCreateGraph).not.toHaveBeenCalled();
    expect(mockEnableGraph).not.toHaveBeenCalled();
  });

  test("try set audio device and graph, graph not defined", async () => {
    const currentAudioDevice = {
      type: "something",
      name: "my cool something mic",
      bufferSize: 0,
      sampleRate: 0,
    };
    const { store, persistor } = configureStore({
      ducks: {
        currentAudioDevice: currentAudioDevice,
      },
      dashboard: {
        currentlyRunning: "running",
        graphs: [],
      },
    });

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

    const mockSetAudioDevice = jest.fn();
    const mockCurrentAudioDevice = jest.fn();
    const mockCreateGraph = jest.fn();
    const mockEnableGraph = jest.fn();
    mockCurrentAudioDevice.mockResolvedValue({
      device: {
        type: "something",
        io: "INPUT",
        name: "my cool something mic",
        bufferSize: 0,
        sampleRate: 0,
      },
    });
    services.audio.SetAudioDevice = mockSetAudioDevice;
    services.audio.CurrentAudioDevice = mockCurrentAudioDevice;
    services.audio.CreateGraph = mockCreateGraph;
    services.audio.EnableGraph = mockEnableGraph;

    // const comp = Servi
    await act(async () => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          theme={theme}
          services={services}
          extraProps={{
            routerProps: { initialEntries: ["/settings"] },
          }}
        >
          <Settings />
        </Harness>
      );
    });

    await act(async () => {
      // trigger the running callback
      services.processRunner.runningCb();
    });

    expect(mockSetAudioDevice).toHaveBeenCalled();
    expect(mockCurrentAudioDevice).toHaveBeenCalled();
    expect(mockCreateGraph).not.toHaveBeenCalled();
    expect(mockEnableGraph).not.toHaveBeenCalled();
  });

  test("try set audio device and graph", async () => {
    const currentAudioDevice = {
      type: "something",
      name: "my cool something mic",
      bufferSize: 0,
      sampleRate: 0,
    };
    const { store, persistor } = configureStore({
      ducks: {
        currentAudioDevice: currentAudioDevice,
      },
      dashboard: {
        currentlyRunning: "running",
        graphs: [
          {
            id: "running",
          },
        ],
      },
    });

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

    const mockSetAudioDevice = jest.fn();
    const mockCurrentAudioDevice = jest.fn();
    const mockCreateGraph = jest.fn();
    const mockEnableGraph = jest.fn();
    mockCurrentAudioDevice.mockResolvedValue({
      device: {
        type: "something",
        io: "INPUT",
        name: "my cool something mic",
        bufferSize: 0,
        sampleRate: 0,
      },
    });
    services.audio.SetAudioDevice = mockSetAudioDevice;
    services.audio.CurrentAudioDevice = mockCurrentAudioDevice;
    services.audio.CreateGraph = mockCreateGraph;
    services.audio.EnableGraph = mockEnableGraph;

    // const comp = Servi
    await act(async () => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          theme={theme}
          services={services}
          extraProps={{
            routerProps: { initialEntries: ["/settings"] },
          }}
        >
          <Settings />
        </Harness>
      );
    });

    await act(async () => {
      // trigger the running callback
      services.processRunner.startCb();
      services.processRunner.runningCb();
      services.processRunner.stopCb();
    });

    expect(mockSetAudioDevice).toHaveBeenCalled();
    expect(mockCurrentAudioDevice).toHaveBeenCalled();
    expect(mockCreateGraph).toHaveBeenCalled();
    expect(mockEnableGraph).toHaveBeenCalled();
  });
  describe("Audio", () => {
    test("renders audio tab", async () => {
      act(() => {
        render(
          <Harness
            extraProps={{
              routerProps: { initialEntries: ["/settings"] },
            }}
          >
            <Settings />
          </Harness>
        );
      });

      expect(screen.queryByText(/List Devices/i)).toBeFalsy();

      const audioTab = await screen.findByTestId("audio-settings");
      act(() => {
        audioTab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });

      expect(screen.queryByText(/List Devices/i)).toBeVisible();
    });

    test("lists audio devices", async () => {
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

      const mockListAudioDevices = jest.fn();
      mockListAudioDevices.mockResolvedValue({ devices: [] });
      services.audio.ListAudioDevices = mockListAudioDevices;

      act(() => {
        render(
          <Harness
            store={store}
            persistor={persistor}
            theme={theme}
            services={services}
            extraProps={{
              routerProps: { initialEntries: ["/settings"] },
            }}
          >
            <Settings />
          </Harness>
        );
      });

      expect(screen.queryByText(/List Devices/i)).toBeFalsy();

      const audioTab = await screen.findByTestId("audio-settings");
      await act(async () => {
        audioTab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });

      const listAudioDeviceButton = await screen.findByTestId(
        "list-devices-button"
      );

      expect(listAudioDeviceButton).toBeVisible();

      await act(async () => {
        fireEvent.click(listAudioDeviceButton);
      });

      expect(mockListAudioDevices).toHaveBeenCalled();
      persistor.purge();
    });

    test("select audio device", async () => {
      const audioDevices = [
        { type: "asio", io: "INPUT", name: "my cool mic" },
        { type: "something", io: "INPUT", name: "my cool something mic" },
        { type: "something", io: "OUTPUT", name: "my cool something mic" },
      ];
      const currentAudioDevice = {
        type: "something",
        name: "",
        bufferSize: 0,
        sampleRate: 0,
      };
      const { store, persistor } = configureStore({
        ducks: {
          audioDevices: audioDevices,
          currentAudioDevice: currentAudioDevice,
        },
      });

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

      const mockSetAudioDevice = jest.fn();
      const mockCurrentAudioDevice = jest.fn();

      mockCurrentAudioDevice.mockResolvedValue({
        device: {
          type: "something",
          io: "INPUT",
          name: "my cool something mic",
          bufferSize: 0,
          sampleRate: 0,
        },
      });

      services.audio.SetAudioDevice = mockSetAudioDevice;
      services.audio.CurrentAudioDevice = mockCurrentAudioDevice;

      act(() => {
        render(
          <Harness
            store={store}
            persistor={persistor}
            theme={theme}
            services={services}
            extraProps={{
              routerProps: { initialEntries: ["/settings"] },
            }}
          >
            <Settings />
          </Harness>
        );
      });

      expect(screen.queryByText(/List Devices/i)).toBeFalsy();

      const audioTab = await screen.findByTestId("audio-settings");
      await act(async () => {
        audioTab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });

      const select = await screen.findByTestId("audio-device-select");
      expect(select).toBeInTheDocument();
      fireEvent.mouseDown(select.firstChild);
      await act(async () => {
        screen.getAllByRole("option")[0].click();
      });

      expect(mockSetAudioDevice).toHaveBeenCalled();
      expect(mockCurrentAudioDevice).toHaveBeenCalled();
      persistor.purge();
    });

    test("select audio device type", async () => {
      const audioDevices = [
        { type: "asio", io: "INPUT", name: "my cool mic" },
        { type: "something", io: "INPUT", name: "my cool something mic" },
        { type: "something", io: "OUTPUT", name: "my cool something mic" },
      ];
      const currentAudioDevice = {
        type: "",
        name: "",
        bufferSize: 0,
        sampleRate: 0,
      };
      const { store, persistor } = configureStore({
        ducks: {
          audioDevices: audioDevices,
          currentAudioDevice: currentAudioDevice,
        },
      });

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

      act(() => {
        render(
          <Harness
            store={store}
            persistor={persistor}
            theme={theme}
            services={services}
            extraProps={{
              routerProps: { initialEntries: ["/settings"] },
            }}
          >
            <Settings />
          </Harness>
        );
      });

      expect(screen.queryByText(/List Devices/i)).toBeFalsy();

      const audioTab = await screen.findByTestId("audio-settings");
      act(() => {
        audioTab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });

      const select = await screen.findByTestId("audio-engine-select");
      expect(select).toBeInTheDocument();

      fireEvent.mouseDown(select.firstChild);
      await act(async () => {
        screen.getAllByRole("option")[1].click();
      });

      expect(store.getState().ducks.currentAudioDevice.type).toBe("something");
    });
  });

  describe("Ducks", () => {
    test("renders ducks tab", async () => {
      act(() => {
        render(
          <Harness
            extraProps={{
              routerProps: { initialEntries: ["/settings"] },
            }}
          >
            <Settings />
          </Harness>
        );
      });

      expect(screen.queryByText(/Save/i)).toBeFalsy();

      const audioTab = await screen.findByTestId("ducks-settings");
      act(() => {
        audioTab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });

      expect(screen.queryByText(/Save/i)).toBeVisible();
    });

    test("updates exe path", async () => {
      const { store, persistor } = configureStore({
        settings: {
          ducks: {
            exe: "",
            configPath: "",
            endpoints: {
              auth: "auth",
              graph: "graph",
            },
          },
        },
      });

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

      const mockListAudioDevices = jest.fn();
      mockListAudioDevices.mockResolvedValue({ devices: [] });
      services.audio.ListAudioDevices = mockListAudioDevices;

      act(() => {
        render(
          <Harness
            store={store}
            persistor={persistor}
            theme={theme}
            services={services}
            extraProps={{
              routerProps: { initialEntries: ["/settings/ducks"] },
            }}
          >
            <Settings />
          </Harness>
        );
      });

      // expect(screen.queryByText(/Save/i)).toBeFalsy();

      const textbox = await screen.findByTestId("ducks-exe-path");
      act(() => {
        fireEvent.change(textbox.querySelector("input"), {
          target: { value: "something.exe" },
        });
      });

      expect(store.getState().settings.ducks.exe).toBe("something.exe");
      persistor.purge();
    });

    test("updates exe config path", async () => {
      const { store, persistor } = configureStore({
        settings: {
          ducks: {
            exe: "",
            configPath: "",
            endpoint: "",
            endpoints: {
              auth: "auth",
              graph: "graph",
            },
          },
        },
      });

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

      const mockListAudioDevices = jest.fn();
      mockListAudioDevices.mockResolvedValue({ devices: [] });
      services.audio.ListAudioDevices = mockListAudioDevices;

      act(() => {
        render(
          <Harness
            store={store}
            persistor={persistor}
            theme={theme}
            services={services}
            extraProps={{
              routerProps: { initialEntries: ["/settings/ducks"] },
            }}
          >
            <Settings />
          </Harness>
        );
      });

      // expect(screen.queryByText(/Save/i)).toBeFalsy();

      const textbox = await screen.findByTestId("ducks-exe-config-path");
      act(() => {
        fireEvent.change(textbox.querySelector("input"), {
          target: { value: "/some/config.cfg" },
        });
      });

      expect(store.getState().settings.ducks.configPath).toBe(
        "/some/config.cfg"
      );
      persistor.purge();
    });

    test("updates audio server endpoint", async () => {
      const { store, persistor } = configureStore({
        settings: {
          ducks: {
            exe: "",
            configPath: "",
            endpoint: "",
            endpoints: {
              auth: "auth",
              graph: "graph",
            },
          },
        },
      });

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

      const mockListAudioDevices = jest.fn();
      mockListAudioDevices.mockResolvedValue({ devices: [] });
      services.audio.ListAudioDevices = mockListAudioDevices;

      act(() => {
        render(
          <Harness
            store={store}
            persistor={persistor}
            theme={theme}
            services={services}
            extraProps={{
              routerProps: { initialEntries: ["/settings/ducks"] },
            }}
          >
            <Settings />
          </Harness>
        );
      });

      // expect(screen.queryByText(/Save/i)).toBeFalsy();

      const textbox = await screen.findByTestId("ducks-server-address");
      act(() => {
        fireEvent.change(textbox.querySelector("input"), {
          target: { value: "http://localhost" },
        });
      });

      expect(store.getState().settings.ducks.endpoint).toBe("http://localhost");
      persistor.purge();
    });

    test("clear logs", async () => {
      const { store, persistor } = configureStore({
        settings: {
          ducks: {
            exe: "",
            configPath: "",
            endpoint: "",
            logs: ["something"],
            endpoints: {
              auth: "auth",
              graph: "graph",
            },
          },
        },
      });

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

      const mockListAudioDevices = jest.fn();
      mockListAudioDevices.mockResolvedValue({ devices: [] });
      services.audio.ListAudioDevices = mockListAudioDevices;

      act(() => {
        render(
          <Harness
            store={store}
            persistor={persistor}
            theme={theme}
            services={services}
            extraProps={{
              routerProps: { initialEntries: ["/settings/ducks"] },
            }}
          >
            <Settings />
          </Harness>
        );
      });

      // expect(screen.queryByText(/Save/i)).toBeFalsy();

      const button = await screen.findByTestId("clear-ducks-log-button");
      act(() => {
        fireEvent.click(button);
      });

      expect(store.getState().settings.ducks.logs).toHaveLength(0);
      persistor.purge();
    });

    test("add logs", async () => {
      const { store, persistor } = configureStore({
        settings: {
          ducks: {
            exe: "",
            configPath: "",
            endpoint: "",
            logs: [],
            endpoints: {
              auth: "auth",
              graph: "graph",
            },
          },
        },
      });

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

      const mockListAudioDevices = jest.fn();
      mockListAudioDevices.mockResolvedValue({ devices: [] });
      services.audio.ListAudioDevices = mockListAudioDevices;

      await act(async () => {
        render(
          <Harness
            store={store}
            persistor={persistor}
            theme={theme}
            services={services}
            extraProps={{
              routerProps: { initialEntries: ["/settings/ducks"] },
            }}
          >
            <Settings />
          </Harness>
        );
      });

      // expect(screen.queryByText(/Save/i)).toBeFalsy();
      await act(async () => {
        services.processRunner.loggerCb("something");
      });

      expect(store.getState().settings.ducks.logs).toHaveLength(1);
      persistor.purge();
    });
  });

  describe("Logout", () => {
    test("logs user out", async () => {
      const { store, persistor } = configureStore({
        auth: {
          token: "abc",
          isLoggedIn: true,
          user: {
            id: "someid",
          },
        },
      });

      act(() => {
        render(
          <Harness
            store={store}
            persistor={persistor}
            extraProps={{
              routerProps: { initialEntries: ["/settings"] },
            }}
          >
            <Settings />
          </Harness>
        );
      });
      const logoutButton = await screen.findByTestId("logout-settings");
      expect(logoutButton).toBeVisible();
      expect(store.getState().auth.token).toBe("abc");
      expect(store.getState().auth.isLoggedIn).toBeTruthy();
      expect(store.getState().auth.user.id).toBe("someid");

      act(() => {
        logoutButton.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      expect(store.getState().auth.token).toBe("");
      expect(store.getState().auth.isLoggedIn).toBeFalsy();
      expect(store.getState().auth.user.id).toBeUndefined();
    });
  });
});
