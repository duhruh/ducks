import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "react-dom/test-utils";
import configureServices from "../services/configureServices";
import configureStore from "../store";
import { Harness } from "../testing";
import Dashboard from "./Dashboard";

jest.mock("@mui/material/Slider", () => (props) => {
  // console.log(props);
  const { id, name, min, max, onChangeCommitted } = props;
  return (
    <input
      data-testid={props["data-testid"]}
      type="range"
      id={id}
      name={name}
      min={min}
      max={max}
      onChange={(e) => {
        onChangeCommitted(e, e.target.value);
      }}
    />
  );
});

describe("Dashboard", () => {
  test("renders", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
      },
      ducks: {
        isRunning: false,
      },
    });
    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          extraProps={{ routerProps: { initialEntries: ["/dashboard"] } }}
        >
          <Dashboard />
        </Harness>
      );
    });
    expect(await screen.findByTestId("spectrum")).toBeVisible();
    expect(await screen.findByTestId("list-graphs")).toBeInTheDocument();
    expect(await screen.findByTestId("volume-slider")).toBeInTheDocument();
  });
  test("list graphs", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
      },
      ducks: {
        isRunning: false,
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
    const mockListGraphs = jest.fn();
    const mockRegisterStreamCallbacks = jest.fn();
    const mockSpectrumAnalyserStop = jest.fn();
    services.audio.ListGraphs = mockListGraphs;
    services.audio.registerStreamCallbacks = mockRegisterStreamCallbacks;
    services.audio.SpectrumAnalyserStop = mockSpectrumAnalyserStop;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/dashboard"] } }}
        >
          <Dashboard />
        </Harness>
      );
    });

    const listGraphsButton = await screen.findByTestId("list-graphs");
    expect(listGraphsButton).toBeInTheDocument();

    mockListGraphs.mockResolvedValue({
      graphs: [{ id: "1", nodes: [], connections: [] }],
    });
    await act(async () => {
      listGraphsButton.dispatchEvent(
        new MouseEvent("click", { bubbles: true })
      );
    });

    expect(mockListGraphs).toHaveBeenCalled();
  });

  test("toggle run does not work when audio engine is not running", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [{ id: "1", nodes: [], connections: [] }],
      },
      ducks: {
        isRunning: false,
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
    const mockListGraphs = jest.fn();
    const mockRegisterStreamCallbacks = jest.fn();
    const mockSpectrumAnalyserStop = jest.fn();
    services.audio.ListGraphs = mockListGraphs;
    services.audio.registerStreamCallbacks = mockRegisterStreamCallbacks;
    services.audio.SpectrumAnalyserStop = mockSpectrumAnalyserStop;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/dashboard"] } }}
        >
          <Dashboard />
        </Harness>
      );
    });

    const runToggle = await screen.findByTestId("toggle-run-0");
    expect(runToggle).toBeInTheDocument();
    expect(runToggle.firstChild).toBeDisabled();
  });

  test("toggle run turns off graph if running", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [{ id: "1", nodes: [], connections: [] }],
        currentlyRunning: "1",
      },
      ducks: {
        isRunning: true,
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
    const mockStopGraph = jest.fn();
    const mockRegisterStreamCallbacks = jest.fn();
    const mockSpectrumAnalyserStop = jest.fn();
    services.audio.StopGraph = mockStopGraph;
    services.audio.registerStreamCallbacks = mockRegisterStreamCallbacks;
    services.audio.SpectrumAnalyserStop = mockSpectrumAnalyserStop;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/dashboard"] } }}
        >
          <Dashboard />
        </Harness>
      );
    });

    const runToggle = await screen.findByTestId("toggle-run-0");
    expect(runToggle).toBeInTheDocument();
    await act(async () => {
      runToggle.firstChild.dispatchEvent(
        new MouseEvent("click", { bubbles: true })
      );
    });

    expect(mockStopGraph).toHaveBeenCalled();
    expect(store.getState().dashboard.currentlyRunning).toBe("");
  });

  test("toggle run turns on graph if not running", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [{ id: "1", nodes: [], connections: [] }],
        currentlyRunning: "",
      },
      ducks: {
        isRunning: true,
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
    const mockCreateGraph = jest.fn();
    const mockEnableGraph = jest.fn();
    const mockRegisterStreamCallbacks = jest.fn();
    const mockSpectrumAnalyserStop = jest.fn();
    services.audio.EnableGraph = mockEnableGraph;
    services.audio.CreateGraph = mockCreateGraph;
    services.audio.registerStreamCallbacks = mockRegisterStreamCallbacks;
    services.audio.SpectrumAnalyserStop = mockSpectrumAnalyserStop;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/dashboard"] } }}
        >
          <Dashboard />
        </Harness>
      );
    });

    const runToggle = await screen.findByTestId("toggle-run-0");
    expect(runToggle).toBeInTheDocument();
    await act(async () => {
      runToggle.firstChild.dispatchEvent(
        new MouseEvent("click", { bubbles: true })
      );
    });

    expect(mockCreateGraph).toHaveBeenCalled();
    expect(mockEnableGraph).toHaveBeenCalled();
    expect(store.getState().dashboard.currentlyRunning).toBe("1");
  });

  test("edits the selected graph", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [{ id: "1", nodes: [], connections: [] }],
        currentlyRunning: "",
      },
      ducks: {
        isRunning: true,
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
    const mockCreateGraph = jest.fn();
    const mockEnableGraph = jest.fn();
    const mockRegisterStreamCallbacks = jest.fn();
    const mockSpectrumAnalyserStop = jest.fn();
    services.audio.EnableGraph = mockEnableGraph;
    services.audio.CreateGraph = mockCreateGraph;
    services.audio.registerStreamCallbacks = mockRegisterStreamCallbacks;
    services.audio.SpectrumAnalyserStop = mockSpectrumAnalyserStop;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/dashboard"] } }}
        >
          <Dashboard />
        </Harness>
      );
    });

    const editButton = await screen.findByTestId("edit-graph-0");
    expect(editButton).toBeInTheDocument();
    await act(async () => {
      editButton.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(store.getState().graph.editGraph).toStrictEqual({
      id: "1",
      nodes: [],
      connections: [],
    });
  });

  test("master volume won't change if audio server not running", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [{ id: "1", nodes: [], connections: [] }],
        currentlyRunning: "",
      },
      ducks: {
        isRunning: false,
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

    const mockSetMasterGain = jest.fn();
    const mockRegisterStreamCallbacks = jest.fn();
    const mockSpectrumAnalyserStop = jest.fn();
    services.audio.SetMasterGain = mockSetMasterGain;
    services.audio.registerStreamCallbacks = mockRegisterStreamCallbacks;
    services.audio.SpectrumAnalyserStop = mockSpectrumAnalyserStop;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/dashboard"] } }}
        >
          <Dashboard />
        </Harness>
      );
    });

    const volumeSlider = await screen.findByTestId("volume-slider");
    expect(volumeSlider).toBeInTheDocument();

    await act(async () => {
      fireEvent.change(volumeSlider, { target: { value: 2 } });
    });
    expect(mockSetMasterGain).not.toHaveBeenCalled();
  });

  test("master volume won't change if graph not selected", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [{ id: "1", nodes: [], connections: [] }],
        currentlyRunning: "",
      },
      ducks: {
        isRunning: true,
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

    const mockSetMasterGain = jest.fn();
    const mockRegisterStreamCallbacks = jest.fn();
    const mockSpectrumAnalyserStop = jest.fn();
    services.audio.SetMasterGain = mockSetMasterGain;
    services.audio.registerStreamCallbacks = mockRegisterStreamCallbacks;
    services.audio.SpectrumAnalyserStop = mockSpectrumAnalyserStop;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/dashboard"] } }}
        >
          <Dashboard />
        </Harness>
      );
    });

    const volumeSlider = await screen.findByTestId("volume-slider");
    expect(volumeSlider).toBeInTheDocument();

    await act(async () => {
      fireEvent.change(volumeSlider, { target: { value: 2 } });
    });
    expect(mockSetMasterGain).not.toHaveBeenCalled();
  });

  test("master volume changes", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [{ id: "1", nodes: [], connections: [] }],
        currentlyRunning: "1",
      },
      ducks: {
        isRunning: true,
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

    const mockSetMasterGain = jest.fn();
    const mockRegisterStreamCallbacks = jest.fn();
    const mockSpectrumAnalyserStop = jest.fn();
    services.audio.SetMasterGain = mockSetMasterGain;
    services.audio.registerStreamCallbacks = mockRegisterStreamCallbacks;
    services.audio.SpectrumAnalyserStop = mockSpectrumAnalyserStop;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/dashboard"] } }}
        >
          <Dashboard />
        </Harness>
      );
    });

    const volumeSlider = await screen.findByTestId("volume-slider");
    expect(volumeSlider).toBeInTheDocument();

    await act(async () => {
      fireEvent.change(volumeSlider, { target: { value: 2 } });
    });
    expect(mockSetMasterGain).toHaveBeenCalledWith(0.02);
  });
});
