import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { act } from "react-dom/test-utils";
import uuid from "react-uuid";
import {
  getAudioNodes,
  getMidiNodes,
  graphToProto,
} from "../components/graph/types";
import { configureServicesSingleton } from "../services/configureServices";
import configureStore from "../store";
import { Harness } from "../testing";
import GraphEditor from "./GraphEditor";

jest.mock("@mui/material/TextField", () => (props) => {
  const { id, name, onChange } = props;
  return (
    <input
      data-testid={props["data-testid"]}
      id={id}
      name={name}
      type="text"
      onChange={(e) => {
        onChange(e);
      }}
    />
  );
});

Object.defineProperties(window.HTMLElement.prototype, {
  offsetWidth: {
    get: function () {
      return this.tagName === "div" ? 100 : 500;
    },
  },
  offsetHeight: {
    get: function () {
      return this.tagName === "div" ? 100 : 500;
    },
  },
});

describe("GraphEditor", () => {
  test("renders", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
      },
      ducks: {
        isRunning: false,
      },
      graph: {
        ownedGraph: {
          name: "professional mic",
        },
        editGraph: {
          nodes: [],
          connections: [],
        },
        messages: [],
      },
    });

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    expect(await screen.findByTestId("graph")).toBeInTheDocument();
  });

  test("shows graph messages", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
      },
      ducks: {
        isRunning: false,
      },
      graph: {
        ownedGraph: {
          name: "professional mic",
        },
        editGraph: {
          nodes: [],
          connections: [],
        },
        messages: [
          {
            text: "graph error",
            severity: "error",
          },
        ],
      },
    });

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const alert = await screen.findByTestId("graph-message-0");
    expect(alert).toBeInTheDocument();
    expect(alert).toHaveTextContent("graph error");
  });

  test("clicking new graph creates a new graph", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
      },
      ducks: {
        isRunning: false,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          name: "",
        },
        editGraph: {
          nodes: [],
          connections: [],
        },
        messages: [],
      },
    });

    let services = configureServicesSingleton({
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
    mockCreateGraph.mockResolvedValue({ body: { graph: {} } });
    services.graph.createGraph = mockCreateGraph;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const newGraphButton = await screen.findByTestId("new-graph-button");
    expect(newGraphButton).toBeInTheDocument();

    await act(async () => {
      newGraphButton.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(mockCreateGraph).toHaveBeenCalled();

    expect(store.getState().graph.editGraph.nodes).toStrictEqual([
      {
        data: {
          isLocked: false,
          ports: [
            {
              id: "output-0",
              isMidi: false,
            },
            {
              id: "output-1",
              isMidi: false,
            },
          ],
        },
        draggable: false,
        id: "audio-input",
        position: {
          x: 10,
          y: 10,
        },
        type: "InputAudio",
      },
      {
        data: {
          isLocked: false,
          ports: [
            {
              id: "input-0",
              isMidi: false,
            },
            {
              id: "input-1",
              isMidi: false,
            },
          ],
        },
        draggable: false,
        id: "audio-output",
        position: {
          x: 500,
          y: 10,
        },
        type: "OutputAudio",
      },
    ]);
  });

  test("clicking new graph twice wont create a new graph", async () => {
    const nodes = getAudioNodes();
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
      },
      ducks: {
        isRunning: false,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          uuid: "some-id",
          name: "SOME_NAME",
          graph: graphToProto({
            id: "RUNNING_GRAPH",
            nodes: nodes,
            connections: [],
          }),
        },
        editGraph: {
          id: "RUNNING_GRAPH",
          nodes: nodes,
          connections: [],
        },
        messages: [],
      },
    });

    let services = configureServicesSingleton({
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
    mockCreateGraph.mockResolvedValue({ body: { graph: {} } });
    services.graph.createGraph = mockCreateGraph;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const newGraphButton = await screen.findByTestId("new-graph-button");
    expect(newGraphButton).toBeInTheDocument();

    await act(async () => {
      newGraphButton.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(mockCreateGraph).not.toHaveBeenCalled();
  });

  test("changing the graph name", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
      },
      ducks: {
        isRunning: false,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          name: "",
        },
        editGraph: {
          id: "",
          nodes: [],
          connections: [],
        },
        messages: [],
      },
    });

    let services = configureServicesSingleton({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });
    const mockUpdateGraph = jest.fn();
    mockUpdateGraph.mockResolvedValue({ body: { graph: { name: "hello" } } });
    services.graph.updateGraph = mockUpdateGraph;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const graphNameTextBox = await screen.findByTestId("graph-name");
    expect(graphNameTextBox).toBeInTheDocument();

    await act(async () => {
      fireEvent.change(graphNameTextBox, { target: { value: "hello" } });
    });

    expect(mockUpdateGraph).toHaveBeenCalled();
    expect(store.getState().graph.ownedGraph.name).toBe("hello");
  });

  test("saving graph needs a id.", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
      },
      ducks: {
        isRunning: false,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          name: "",
        },
        editGraph: {
          id: "",
          nodes: [],
          connections: [],
        },
        messages: [],
      },
    });

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const saveGraphButton = await screen.findByTestId("save-graph-button");
    expect(saveGraphButton).toBeInTheDocument();

    await act(async () => {
      saveGraphButton.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    const errorMessage = await screen.findByTestId("graph-message-0");
    expect(errorMessage).toBeInTheDocument();
    expect(errorMessage).toHaveTextContent("Graph needs id.");
  });

  test("saving a graph requires audio server to be running.", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
      },
      ducks: {
        isRunning: false,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          name: "",
        },
        editGraph: {
          id: "abc-123",
          nodes: [],
          connections: [],
        },
        messages: [],
      },
    });

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const saveGraphButton = await screen.findByTestId("save-graph-button");
    expect(saveGraphButton).toBeInTheDocument();

    await act(async () => {
      saveGraphButton.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    const errorMessage = await screen.findByTestId("graph-message-0");
    expect(errorMessage).toBeInTheDocument();
    expect(errorMessage).toHaveTextContent("Ducks server isn't running.");
  });

  test("saving a graph loads it into the audio server and displays a message.", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
      },
      ducks: {
        isRunning: true,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          name: "",
        },
        editGraph: {
          id: "abc-123",
          nodes: [],
          connections: [],
        },
        messages: [],
      },
    });

    let services = configureServicesSingleton({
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
    mockCreateGraph.mockResolvedValue({});
    services.audio.CreateGraph = mockCreateGraph;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const saveGraphButton = await screen.findByTestId("save-graph-button");
    expect(saveGraphButton).toBeInTheDocument();

    await act(async () => {
      saveGraphButton.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    const errorMessage = await screen.findByTestId("graph-message-0");
    expect(errorMessage).toBeInTheDocument();
    expect(errorMessage).toHaveTextContent("Graph probably saved.");
  });

  test("adds midi nodes to graph - no audio server update.", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
      },
      ducks: {
        isRunning: false,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          name: "",
        },
        editGraph: {
          id: "",
          nodes: [],
          connections: [],
        },
        messages: [],
      },
    });

    let services = configureServicesSingleton({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });
    const mockAddNode = jest.fn();
    const mockUpdateGraph = jest.fn();
    mockUpdateGraph.mockResolvedValue({ body: { graph: {} } });
    services.audio.AddNode = mockAddNode;
    services.graph.updateGraph = mockUpdateGraph;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const addRemoveMidiSwitch = await screen.findByTestId(
      "add-remove-midi-switch"
    );
    expect(addRemoveMidiSwitch).toBeInTheDocument();

    await act(async () => {
      addRemoveMidiSwitch.dispatchEvent(
        new MouseEvent("click", { bubbles: true })
      );
    });

    expect(store.getState().graph.editGraph).toStrictEqual({
      connections: [],
      id: "",
      nodes: [
        {
          data: {
            isLocked: false,
            ports: [
              {
                id: "input-69",
                isMidi: true,
              },
            ],
          },
          draggable: false,
          id: "midi-input",
          position: {
            x: 500,
            y: 500,
          },
          type: "InputMidi",
        },
        {
          data: {
            isLocked: false,
            ports: [
              {
                id: "output-69",
                isMidi: true,
              },
            ],
          },
          draggable: false,
          id: "midi-output",
          position: {
            x: 10,
            y: 500,
          },
          type: "OutputMidi",
        },
      ],
    });
    expect(mockUpdateGraph).toHaveBeenCalled();
    expect(mockAddNode).not.toHaveBeenCalled();
  });

  test("adds midi nodes to graph - no audio server update if graph isn't currently running.", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
        currentlyRunning: "RUNNING_GRAPH",
      },
      ducks: {
        isRunning: true,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          name: "",
        },
        editGraph: {
          id: "NOT_RUNNING_GRAPH",
          nodes: [],
          connections: [],
        },
        messages: [],
      },
    });

    let services = configureServicesSingleton({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });
    const mockAddNode = jest.fn();
    const mockUpdateGraph = jest.fn();
    mockUpdateGraph.mockResolvedValue({ body: { graph: {} } });
    services.audio.AddNode = mockAddNode;
    services.graph.updateGraph = mockUpdateGraph;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const addRemoveMidiSwitch = await screen.findByTestId(
      "add-remove-midi-switch"
    );
    expect(addRemoveMidiSwitch).toBeInTheDocument();

    await act(async () => {
      addRemoveMidiSwitch.dispatchEvent(
        new MouseEvent("click", { bubbles: true })
      );
    });

    expect(store.getState().graph.editGraph).toStrictEqual({
      connections: [],
      id: "NOT_RUNNING_GRAPH",
      nodes: [
        {
          data: {
            isLocked: false,
            ports: [
              {
                id: "input-69",
                isMidi: true,
              },
            ],
          },
          draggable: false,
          id: "midi-input",
          position: {
            x: 500,
            y: 500,
          },
          type: "InputMidi",
        },
        {
          data: {
            isLocked: false,
            ports: [
              {
                id: "output-69",
                isMidi: true,
              },
            ],
          },
          draggable: false,
          id: "midi-output",
          position: {
            x: 10,
            y: 500,
          },
          type: "OutputMidi",
        },
      ],
    });
    expect(mockUpdateGraph).toHaveBeenCalled();
    expect(mockAddNode).not.toHaveBeenCalled();
  });

  test("adds midi nodes to graph - updates audio server.", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
        currentlyRunning: "RUNNING_GRAPH",
      },
      ducks: {
        isRunning: true,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          name: "",
        },
        editGraph: {
          id: "RUNNING_GRAPH",
          nodes: [],
          connections: [],
        },
        messages: [],
      },
    });

    let services = configureServicesSingleton({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });
    const mockAddNode = jest.fn();
    const mockUpdateGraph = jest.fn();
    mockUpdateGraph.mockResolvedValue({ body: { graph: {} } });
    services.audio.AddNode = mockAddNode;
    services.graph.updateGraph = mockUpdateGraph;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const addRemoveMidiSwitch = await screen.findByTestId(
      "add-remove-midi-switch"
    );
    expect(addRemoveMidiSwitch).toBeInTheDocument();

    await act(async () => {
      addRemoveMidiSwitch.dispatchEvent(
        new MouseEvent("click", { bubbles: true })
      );
    });

    expect(store.getState().graph.editGraph).toStrictEqual({
      connections: [],
      id: "RUNNING_GRAPH",
      nodes: [
        {
          data: {
            isLocked: false,
            ports: [
              {
                id: "input-69",
                isMidi: true,
              },
            ],
          },
          draggable: false,
          id: "midi-input",
          position: {
            x: 500,
            y: 500,
          },
          type: "InputMidi",
        },
        {
          data: {
            isLocked: false,
            ports: [
              {
                id: "output-69",
                isMidi: true,
              },
            ],
          },
          draggable: false,
          id: "midi-output",
          position: {
            x: 10,
            y: 500,
          },
          type: "OutputMidi",
        },
      ],
    });
    expect(mockUpdateGraph).toHaveBeenCalled();
    expect(mockAddNode).toHaveBeenCalled();
  });

  test("deletes graph.", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
        currentlyRunning: "RUNNING_GRAPH",
      },
      ducks: {
        isRunning: true,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          uuid: "some-id",
          name: "SOME_NAME",
        },
        editGraph: {
          id: "RUNNING_GRAPH",
          nodes: [],
          connections: [],
        },
        messages: [],
      },
    });

    let services = configureServicesSingleton({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });
    const mockDeleteGraph = jest.fn();
    services.graph.deleteGraph = mockDeleteGraph;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const deleteGraphButton = await screen.findByTestId("delete-graph-button");
    expect(deleteGraphButton).toBeInTheDocument();

    await act(async () => {
      deleteGraphButton.dispatchEvent(
        new MouseEvent("click", { bubbles: true })
      );
    });

    expect(store.getState().graph.editGraph).toStrictEqual({
      connections: [],
      id: "",
      nodes: [],
    });
    expect(store.getState().graph.ownedGraph).toStrictEqual({
      graph: {
        connections: [],
        id: "",
        nodes: [],
      },
      name: "",
    });
    expect(mockDeleteGraph).toHaveBeenCalled();
  });

  test("connects two nodes.", async () => {
    let currentElement;
    window.document.elementFromPoint = (x, y) => {
      return currentElement;
    };
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
        currentlyRunning: "RUNNING_GRAPH",
      },
      ducks: {
        isRunning: true,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          uuid: "some-id",
          name: "SOME_NAME",
          graph: graphToProto({
            id: "RUNNING_GRAPH",
            nodes: getAudioNodes(),
            connections: [],
          }),
        },
        editGraph: {
          id: "RUNNING_GRAPH",
          nodes: getAudioNodes(),
          connections: [],
        },
        messages: [],
      },
    });

    let services = configureServicesSingleton({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });
    const mockAddConnection = jest.fn();
    const mockUpdateGraph = jest.fn();
    mockUpdateGraph.mockResolvedValue({ body: { graph: {} } });
    services.audio.AddConnection = mockAddConnection;
    services.graph.updateGraph = mockUpdateGraph;
    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const audioInputNodeOutput0 = await screen.findByTestId(
      "audio-input-output-0"
    );
    const audioOutputNodeInput0 = await screen.findByTestId(
      "audio-output-input-0"
    );

    expect(audioInputNodeOutput0).toBeInTheDocument();
    expect(audioOutputNodeInput0).toBeInTheDocument();

    // const createBubbledEvent = (type, props = {}) => {
    //   const event = new Event(type, { bubbles: true });
    //   Object.assign(event, props);
    //   return event;
    // };

    await act(async () => {
      currentElement = audioInputNodeOutput0;
      fireEvent.mouseDown(audioInputNodeOutput0);
      //   fireEvent.mouseMove(audioOutputNodeInput0);
      currentElement = audioOutputNodeInput0;
      fireEvent.mouseUp(audioOutputNodeInput0);
      //   audioInputNodeOutput0.dispatchEvent(
      //     createBubbledEvent("dragstart", { clientX: 0, clientY: 0 })
      //   );
      //   audioOutputNodeInput0.dispatchEvent(
      //     createBubbledEvent("drop", { clientX: 0, clientY: 1 })
      //   );
    });

    expect(mockUpdateGraph).toHaveBeenCalled();
    expect(mockAddConnection).toHaveBeenCalled();
    expect(store.getState().graph.editGraph.connections).toStrictEqual([
      {
        data: {},
        id: "audio-input-output-0-audio-output-input-0",
        source: "audio-input",
        sourceHandle: "output-0",
        target: "audio-output",
        targetHandle: "input-0",
        type: "custom",
      },
    ]);
  });

  test("remove midi nodes", async () => {
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
        currentlyRunning: "RUNNING_GRAPH",
      },
      ducks: {
        isRunning: true,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          uuid: "some-id",
          name: "SOME_NAME",
          graph: graphToProto({
            id: "RUNNING_GRAPH",
            nodes: getAudioNodes().concat(getMidiNodes()),
            connections: [],
          }),
        },
        editGraph: {
          id: "RUNNING_GRAPH",
          nodes: getAudioNodes().concat(getMidiNodes()),
          connections: [],
        },
        messages: [],
      },
    });

    let services = configureServicesSingleton({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });
    const mockAddNode = jest.fn();
    const mockUpdateGraph = jest.fn();
    mockUpdateGraph.mockResolvedValue({ body: { graph: {} } });
    services.audio.AddNode = mockAddNode;
    services.graph.updateGraph = mockUpdateGraph;

    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const addRemoveMidiSwitch = await screen.findByTestId(
      "add-remove-midi-switch"
    );
    expect(addRemoveMidiSwitch).toBeInTheDocument();

    await act(async () => {
      addRemoveMidiSwitch.dispatchEvent(
        new MouseEvent("click", { bubbles: true })
      );
    });

    expect(store.getState().graph.editGraph).toStrictEqual({
      connections: [],
      id: "RUNNING_GRAPH",
      nodes: [
        {
          data: {
            isLocked: false,
            ports: [
              {
                id: "output-0",
                isMidi: false,
              },
              {
                id: "output-1",
                isMidi: false,
              },
            ],
          },
          draggable: false,
          id: "audio-input",
          position: {
            x: 10,
            y: 10,
          },
          type: "InputAudio",
        },
        {
          data: {
            isLocked: false,
            ports: [
              {
                id: "input-0",
                isMidi: false,
              },
              {
                id: "input-1",
                isMidi: false,
              },
            ],
          },
          draggable: false,
          id: "audio-output",
          position: {
            x: 500,
            y: 10,
          },
          type: "OutputAudio",
        },
      ],
    });
  });

  test("drop plugin", async () => {
    let currentElement;
    window.document.elementFromPoint = (x, y) => {
      return currentElement;
    };
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
        currentlyRunning: "RUNNING_GRAPH",
      },
      ducks: {
        isRunning: true,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          uuid: "some-id",
          name: "SOME_NAME",
          graph: graphToProto({
            id: "RUNNING_GRAPH",
            nodes: getAudioNodes(),
            connections: [],
          }),
        },
        editGraph: {
          id: "RUNNING_GRAPH",
          nodes: getAudioNodes(),
          connections: [],
        },
        messages: [],
      },
      plugins: {
        filter: "",
        plugins: [
          {
            name: "reagate-standalone",
            descriptiveName: "ReaGate (ReaPlugs Edition)",
            pluginFormatName: "VST",
            category: "Effect",
            manufacturerName: "Cockos",
            version: "1.1.0.0",
            fileOrIdentifier:
              "C:\\Program Files\\Steinberg\\VstPlugins\\ReaPlugs\\reagate-standalone.dll",
            id: 1919248244,
            numInputChannels: 4,
            numOutputChannels: 2,
          },
        ],
      },
    });

    let services = configureServicesSingleton({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });
    const mockAddNode = jest.fn();
    const mockUpdateGraph = jest.fn();
    const mockDescribePlugin = jest.fn();
    mockDescribePlugin.mockResolvedValue({
      plugin: { name: "reagate-standalone" },
    });
    mockUpdateGraph.mockResolvedValue({ body: { graph: {} } });
    services.audio.DescribePlugin = mockDescribePlugin;
    services.audio.AddNode = mockAddNode;
    services.graph.updateGraph = mockUpdateGraph;
    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const pluginNode = await screen.findByTestId("draggable-plugin-0");
    const dropArea = await screen.findByTestId("react-flow-drop");

    expect(pluginNode).toBeInTheDocument();
    expect(dropArea).toBeInTheDocument();

    const setData = jest.fn();
    const getData = jest.fn();
    await act(async () => {
      const dragStartEvent = createEvent.dragStart(pluginNode);
      Object.assign(dragStartEvent, {
        dataTransfer: {
          setData: setData,
          effectAllowed: "move",
        },
      });
      const dragOverEvent = createEvent.dragOver(dropArea);
      Object.assign(dragOverEvent, {
        dataTransfer: {
          effectAllowed: "move",
        },
      });
      const dropEvent = createEvent.drop(dropArea);
      Object.assign(dropEvent, {
        clientX: 0,
        clientY: 0,
        dataTransfer: {
          effectAllowed: "move",
          getData: getData,
        },
      });
      fireEvent(pluginNode, dragStartEvent);
      fireEvent(dropArea, dragOverEvent);
      fireEvent(dropArea, dropEvent);
    });

    expect(setData).toHaveBeenCalled();
    expect(getData).toHaveBeenCalled();

    expect(mockDescribePlugin).toHaveBeenCalled();
    expect(mockAddNode).toHaveBeenCalled();
    expect(store.getState().graph.editGraph.nodes).toMatchObject([
      {
        data: {
          isLocked: false,
          ports: [
            {
              id: "output-0",
              isMidi: false,
            },
            {
              id: "output-1",
              isMidi: false,
            },
          ],
        },
        draggable: false,
        id: "audio-input",
        position: {
          x: 10,
          y: 10,
        },
        type: "InputAudio",
      },
      {
        data: {
          isLocked: false,
          ports: [
            {
              id: "input-0",
              isMidi: false,
            },
            {
              id: "input-1",
              isMidi: false,
            },
          ],
        },
        draggable: false,
        id: "audio-output",
        position: {
          x: 500,
          y: 10,
        },
        type: "OutputAudio",
      },
      {
        data: {
          instance: {
            name: "reagate-standalone",
          },
          isLocked: false,
          name: "reagate-standalone",
          ports: [],
        },
        draggable: true,
        position: {
          x: 0,
          y: 0,
        },
        type: "Plugin",
      },
    ]);
  });

  test("launch plugin editor not available when audio server not running", async () => {
    // let currentElement;
    // window.document.elementFromPoint = (x, y) => {
    //   return currentElement;
    // };
    const nodes = getAudioNodes().concat({
      id: uuid(),
      data: {
        instance: {
          name: "reagate-standalone",
        },
        isLocked: false,
        name: "reagate-standalone",
        ports: [],
      },
      draggable: true,
      position: {
        x: 0,
        y: 0,
      },
      type: "Plugin",
    });
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
        currentlyRunning: "RUNNING_GRAPH",
      },
      ducks: {
        isRunning: false,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          uuid: "some-id",
          name: "SOME_NAME",
          graph: graphToProto({
            id: "RUNNING_GRAPH",
            nodes: nodes,
            connections: [],
          }),
        },
        editGraph: {
          id: "RUNNING_GRAPH",
          nodes: nodes,
          connections: [],
        },
        messages: [],
      },
      plugins: {
        filter: "",
        plugins: [
          {
            name: "reagate-standalone",
            descriptiveName: "ReaGate (ReaPlugs Edition)",
            pluginFormatName: "VST",
            category: "Effect",
            manufacturerName: "Cockos",
            version: "1.1.0.0",
            fileOrIdentifier:
              "C:\\Program Files\\Steinberg\\VstPlugins\\ReaPlugs\\reagate-standalone.dll",
            id: 1919248244,
            numInputChannels: 4,
            numOutputChannels: 2,
          },
        ],
      },
    });

    let services = configureServicesSingleton({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });
    const mockAddNode = jest.fn();
    const mockUpdateGraph = jest.fn();
    const mockDescribePlugin = jest.fn();
    const mockGetPosition = jest.fn();

    services.audio.DescribePlugin = mockDescribePlugin;
    services.audio.AddNode = mockAddNode;
    services.graph.updateGraph = mockUpdateGraph;
    services.window.getPosition = mockGetPosition;
    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const launchPluginEditorButton = await screen.findByTestId(
      "launch-plugin-editor-2"
    );

    expect(launchPluginEditorButton).toBeInTheDocument();
    expect(launchPluginEditorButton).toBeDisabled();
  });

  test("launch plugin editor not available when edit graph is not current graph", async () => {
    // let currentElement;
    // window.document.elementFromPoint = (x, y) => {
    //   return currentElement;
    // };
    const nodes = getAudioNodes().concat({
      id: uuid(),
      data: {
        instance: {
          name: "reagate-standalone",
        },
        isLocked: false,
        name: "reagate-standalone",
        ports: [],
      },
      draggable: true,
      position: {
        x: 0,
        y: 0,
      },
      type: "Plugin",
    });
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
        currentlyRunning: "RUNNING_GRAPH",
      },
      ducks: {
        isRunning: true,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          uuid: "some-id",
          name: "SOME_NAME",
          graph: graphToProto({
            id: "NOT_RUNNING_GRAPH",
            nodes: nodes,
            connections: [],
          }),
        },
        editGraph: {
          id: "NOT_RUNNING_GRAPH",
          nodes: nodes,
          connections: [],
        },
        messages: [],
      },
      plugins: {
        filter: "",
        plugins: [
          {
            name: "reagate-standalone",
            descriptiveName: "ReaGate (ReaPlugs Edition)",
            pluginFormatName: "VST",
            category: "Effect",
            manufacturerName: "Cockos",
            version: "1.1.0.0",
            fileOrIdentifier:
              "C:\\Program Files\\Steinberg\\VstPlugins\\ReaPlugs\\reagate-standalone.dll",
            id: 1919248244,
            numInputChannels: 4,
            numOutputChannels: 2,
          },
        ],
      },
    });

    let services = configureServicesSingleton({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });
    const mockAddNode = jest.fn();
    const mockUpdateGraph = jest.fn();
    const mockDescribePlugin = jest.fn();
    const mockGetPosition = jest.fn();

    services.audio.DescribePlugin = mockDescribePlugin;
    services.audio.AddNode = mockAddNode;
    services.graph.updateGraph = mockUpdateGraph;
    services.window.getPosition = mockGetPosition;
    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const launchPluginEditorButton = await screen.findByTestId(
      "launch-plugin-editor-2"
    );

    expect(launchPluginEditorButton).toBeInTheDocument();
    expect(launchPluginEditorButton).toBeDisabled();
    expect(mockGetPosition).not.toHaveBeenCalled();
  });

  test("launch plugin editor", async () => {
    // let currentElement;
    // window.document.elementFromPoint = (x, y) => {
    //   return currentElement;
    // };
    const nodes = getAudioNodes().concat({
      id: uuid(),
      data: {
        instance: {
          name: "reagate-standalone",
        },
        isLocked: false,
        name: "reagate-standalone",
        ports: [],
      },
      draggable: true,
      position: {
        x: 0,
        y: 0,
      },
      type: "Plugin",
    });
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
        currentlyRunning: "RUNNING_GRAPH",
      },
      ducks: {
        isRunning: true,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          uuid: "some-id",
          name: "SOME_NAME",
          graph: graphToProto({
            id: "RUNNING_GRAPH",
            nodes: nodes,
            connections: [],
          }),
        },
        editGraph: {
          id: "RUNNING_GRAPH",
          nodes: nodes,
          connections: [],
        },
        messages: [],
      },
      plugins: {
        filter: "",
        plugins: [
          {
            name: "reagate-standalone",
            descriptiveName: "ReaGate (ReaPlugs Edition)",
            pluginFormatName: "VST",
            category: "Effect",
            manufacturerName: "Cockos",
            version: "1.1.0.0",
            fileOrIdentifier:
              "C:\\Program Files\\Steinberg\\VstPlugins\\ReaPlugs\\reagate-standalone.dll",
            id: 1919248244,
            numInputChannels: 4,
            numOutputChannels: 2,
          },
        ],
      },
    });

    let services = configureServicesSingleton({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });
    const mockAddNode = jest.fn();
    const mockUpdateGraph = jest.fn();
    const mockEditPlugin = jest.fn();
    const mockGetPosition = jest.fn();

    mockGetPosition.mockReturnValue([0, 0]);

    services.audio.EditPlugin = mockEditPlugin;
    services.audio.AddNode = mockAddNode;
    services.graph.updateGraph = mockUpdateGraph;
    services.window.getPosition = mockGetPosition;
    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const launchPluginEditorButton = await screen.findByTestId(
      "launch-plugin-editor-2"
    );

    expect(launchPluginEditorButton).toBeInTheDocument();

    await act(async () => {
      launchPluginEditorButton.dispatchEvent(
        new MouseEvent("click", { bubbles: true })
      );
    });
    expect(mockGetPosition).toHaveBeenCalled();
    expect(mockEditPlugin).toHaveBeenCalled();
  });

  test("remove connection", async () => {
    const connections = [
      {
        data: {},
        id: "audio-input-output-0-audio-output-input-0",
        source: "audio-input",
        sourceHandle: "output-0",
        target: "audio-output",
        targetHandle: "input-0",
        type: "custom",
      },
    ];
    const nodes = getAudioNodes();
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
        currentlyRunning: "RUNNING_GRAPH",
      },
      ducks: {
        isRunning: true,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          uuid: "some-id",
          name: "SOME_NAME",
          graph: graphToProto({
            id: "RUNNING_GRAPH",
            nodes: nodes,
            connections: connections,
          }),
        },
        editGraph: {
          id: "RUNNING_GRAPH",
          nodes: nodes,
          connections: connections,
        },
        messages: [],
      },
    });

    let services = configureServicesSingleton({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });
    const mockUpdateGraph = jest.fn();
    const mockDeleteConnection = jest.fn();
    mockUpdateGraph.mockResolvedValue({ body: { graph: {} } });
    services.graph.updateGraph = mockUpdateGraph;
    services.audio.DeleteConnection = mockDeleteConnection;
    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const connectionPath = await screen.findByTestId(
      "connection-line-audio-input-output-0-audio-output-input-0"
    );

    expect(connectionPath).toBeInTheDocument();

    await act(async () => {
      fireEvent.contextMenu(connectionPath);
    });

    expect(mockUpdateGraph).toHaveBeenCalled();
    expect(mockDeleteConnection).toHaveBeenCalled();
    expect(store.getState().graph.editGraph.connections).toStrictEqual([]);
  });

  test("delete node", async () => {
    const nodes = [
      {
        data: {
          isLocked: false,
          ports: [
            {
              id: "output-0",
              isMidi: false,
            },
            {
              id: "output-1",
              isMidi: false,
            },
          ],
        },
        draggable: false,
        id: "audio-input",
        position: {
          x: 10,
          y: 10,
        },
        type: "InputAudio",
      },
      {
        data: {
          isLocked: false,
          ports: [
            {
              id: "input-0",
              isMidi: false,
            },
            {
              id: "input-1",
              isMidi: false,
            },
          ],
        },
        draggable: false,
        id: "audio-output",
        position: {
          x: 500,
          y: 10,
        },
        type: "OutputAudio",
      },
      {
        id: uuid(),
        data: {
          instance: {
            name: "reagate-standalone",
          },
          isLocked: false,
          name: "reagate-standalone",
          ports: [],
        },
        draggable: true,
        position: {
          x: 0,
          y: 0,
        },
        type: "Plugin",
      },
    ];
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
        currentlyRunning: "RUNNING_GRAPH",
      },
      ducks: {
        isRunning: true,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          uuid: "some-id",
          name: "SOME_NAME",
          graph: graphToProto({
            id: "RUNNING_GRAPH",
            nodes: nodes,
            connections: [],
          }),
        },
        editGraph: {
          id: "RUNNING_GRAPH",
          nodes: nodes,
          connections: [],
        },
        messages: [],
      },
      plugins: {
        filter: "",
        plugins: [
          {
            name: "reagate-standalone",
            descriptiveName: "ReaGate (ReaPlugs Edition)",
            pluginFormatName: "VST",
            category: "Effect",
            manufacturerName: "Cockos",
            version: "1.1.0.0",
            fileOrIdentifier:
              "C:\\Program Files\\Steinberg\\VstPlugins\\ReaPlugs\\reagate-standalone.dll",
            id: 1919248244,
            numInputChannels: 4,
            numOutputChannels: 2,
          },
        ],
      },
    });

    let services = configureServicesSingleton({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });
    const mockDeleteNode = jest.fn();
    const mockUpdateGraph = jest.fn();
    const mockDescribePlugin = jest.fn();
    mockDescribePlugin.mockResolvedValue({
      plugin: { name: "reagate-standalone" },
    });
    mockUpdateGraph.mockResolvedValue({ body: { graph: {} } });
    services.audio.DescribePlugin = mockDescribePlugin;
    services.audio.DeleteNode = mockDeleteNode;
    services.graph.updateGraph = mockUpdateGraph;
    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const deletePluginButton = await screen.findByTestId("delete-plugin-2");
    expect(deletePluginButton).toBeInTheDocument();

    await act(async () => {
      deletePluginButton.dispatchEvent(
        new MouseEvent("click", { bubbles: true })
      );
    });

    expect(mockDeleteNode).toHaveBeenCalled();
  });

  test("connection invalid", async () => {
    let currentElement;
    window.document.elementFromPoint = (x, y) => {
      return currentElement;
    };

    const nodes = getAudioNodes().concat(getMidiNodes());
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
        currentlyRunning: "RUNNING_GRAPH",
      },
      ducks: {
        isRunning: true,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          uuid: "some-id",
          name: "SOME_NAME",
          graph: graphToProto({
            id: "RUNNING_GRAPH",
            nodes: nodes,
            connections: [],
          }),
        },
        editGraph: {
          id: "RUNNING_GRAPH",
          nodes: nodes,
          connections: [],
        },
        messages: [],
      },
    });

    let services = configureServicesSingleton({
      auth: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.auth,
      },
      graph: {
        token: store.getState().auth.token,
        endpoint: store.getState().settings.ducks.endpoints.graph,
      },
    });
    const mockAddConnection = jest.fn();
    const mockUpdateGraph = jest.fn();
    mockUpdateGraph.mockResolvedValue({ body: { graph: {} } });
    services.audio.AddConnection = mockAddConnection;
    services.graph.updateGraph = mockUpdateGraph;
    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const audioInputNodeOutput0 = await screen.findByTestId(
      "audio-input-output-0"
    );
    const midiOutputNodeInput0 = await screen.findByTestId(
      "midi-output-input-0"
    );

    expect(audioInputNodeOutput0).toBeInTheDocument();
    expect(midiOutputNodeInput0).toBeInTheDocument();

    // const createBubbledEvent = (type, props = {}) => {
    //   const event = new Event(type, { bubbles: true });
    //   Object.assign(event, props);
    //   return event;
    // };

    await act(async () => {
      currentElement = audioInputNodeOutput0;
      fireEvent.mouseDown(audioInputNodeOutput0);
      //   fireEvent.mouseMove(audioOutputNodeInput0);
      currentElement = midiOutputNodeInput0;
      fireEvent.mouseUp(midiOutputNodeInput0);
      //   audioInputNodeOutput0.dispatchEvent(
      //     createBubbledEvent("dragstart", { clientX: 0, clientY: 0 })
      //   );
      //   audioOutputNodeInput0.dispatchEvent(
      //     createBubbledEvent("drop", { clientX: 0, clientY: 1 })
      //   );
    });

    expect(mockUpdateGraph).not.toHaveBeenCalled();
    expect(mockAddConnection).not.toHaveBeenCalled();
    expect(store.getState().graph.messages).toStrictEqual([
      {
        severity: "warning",
        text: "You cannot connect a midi port to a non-midi port.",
      },
    ]);
  });

  test("lock node", async () => {
    const nodeID = uuid();
    const nodes = getAudioNodes().concat({
      id: nodeID,
      data: {
        instance: {
          name: "reagate-standalone",
        },
        isLocked: false,
        name: "reagate-standalone",
        ports: [],
      },
      draggable: true,
      position: {
        x: 0,
        y: 0,
      },
      type: "Plugin",
    });
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
        currentlyRunning: "RUNNING_GRAPH",
      },
      ducks: {
        isRunning: false,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          uuid: "some-id",
          name: "SOME_NAME",
          graph: graphToProto({
            id: "RUNNING_GRAPH",
            nodes: nodes,
            connections: [],
          }),
        },
        editGraph: {
          id: "RUNNING_GRAPH",
          nodes: nodes,
          connections: [],
        },
        messages: [],
      },
      plugins: {
        filter: "",
        plugins: [
          {
            name: "reagate-standalone",
            descriptiveName: "ReaGate (ReaPlugs Edition)",
            pluginFormatName: "VST",
            category: "Effect",
            manufacturerName: "Cockos",
            version: "1.1.0.0",
            fileOrIdentifier:
              "C:\\Program Files\\Steinberg\\VstPlugins\\ReaPlugs\\reagate-standalone.dll",
            id: 1919248244,
            numInputChannels: 4,
            numOutputChannels: 2,
          },
        ],
      },
    });

    let services = configureServicesSingleton({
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
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const lockNodeSwitch = await screen.findByTestId("lock-node-" + nodeID);

    expect(lockNodeSwitch).toBeInTheDocument();

    await act(async () => {
      lockNodeSwitch.firstChild.dispatchEvent(
        new MouseEvent("click", { bubbles: true })
      );
    });

    expect(store.getState().graph.editGraph.nodes[2].draggable).toBeFalsy();
  });

  test("fliter plugin list", async () => {
    const nodeID = uuid();
    const nodes = getAudioNodes().concat({
      id: nodeID,
      data: {
        instance: {
          name: "reagate-standalone",
        },
        isLocked: false,
        name: "reagate-standalone",
        ports: [],
      },
      draggable: true,
      position: {
        x: 0,
        y: 0,
      },
      type: "Plugin",
    });
    const { store, persistor } = configureStore({
      dashboard: {
        graphs: [],
        currentlyRunning: "RUNNING_GRAPH",
      },
      ducks: {
        isRunning: false,
        currentAudioDevice: {
          name: "",
        },
      },
      graph: {
        ownedGraph: {
          uuid: "some-id",
          name: "SOME_NAME",
          graph: graphToProto({
            id: "RUNNING_GRAPH",
            nodes: nodes,
            connections: [],
          }),
        },
        editGraph: {
          id: "RUNNING_GRAPH",
          nodes: nodes,
          connections: [],
        },
        messages: [],
      },
      plugins: {
        filter: "",
        plugins: [
          {
            name: "reagate-standalone",
            descriptiveName: "ReaGate (ReaPlugs Edition)",
            pluginFormatName: "VST",
            category: "Effect",
            manufacturerName: "Cockos",
            version: "1.1.0.0",
            fileOrIdentifier:
              "C:\\Program Files\\Steinberg\\VstPlugins\\ReaPlugs\\reagate-standalone.dll",
            id: 1919248244,
            numInputChannels: 4,
            numOutputChannels: 2,
          },
        ],
      },
    });

    let services = configureServicesSingleton({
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
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
        >
          <GraphEditor />
        </Harness>
      );
    });

    const filterPluginTextbox = await screen.findByTestId(
      "filter-plugins-textbox"
    );

    expect(filterPluginTextbox).toBeInTheDocument();

    await act(async () => {
      fireEvent.change(filterPluginTextbox.querySelector("input"), {
        target: { value: "hello" },
      });
    });

    expect(store.getState().plugins.filter).toBe("hello");
  });

  //   test("move node", async () => {
  //     let currentElement;
  //     window.document.elementFromPoint = (x, y) => {
  //       return currentElement;
  //     };
  //     const nodeID = uuid();
  //     const nodes = getAudioNodes().concat({
  //       id: nodeID,
  //       data: {
  //         instance: {
  //           name: "reagate-standalone",
  //         },
  //         isLocked: false,
  //         name: "reagate-standalone",
  //         ports: [],
  //       },
  //       draggable: true,
  //       position: {
  //         x: 0,
  //         y: 0,
  //       },
  //       type: "Plugin",
  //     });
  //     const { store, persistor } = configureStore({
  //       dashboard: {
  //         graphs: [],
  //         currentlyRunning: "RUNNING_GRAPH",
  //       },
  //       ducks: {
  //         isRunning: true,
  //         currentAudioDevice: {
  //           name: "",
  //         },
  //       },
  //       graph: {
  //         ownedGraph: {
  //           uuid: "some-id",
  //           name: "SOME_NAME",
  //           graph: graphToProto({
  //             id: "RUNNING_GRAPH",
  //             nodes: nodes,
  //             connections: [],
  //           }),
  //         },
  //         editGraph: {
  //           id: "RUNNING_GRAPH",
  //           nodes: nodes,
  //           connections: [],
  //         },
  //         messages: [],
  //       },
  //       plugins: {
  //         filter: "",
  //         plugins: [
  //           {
  //             name: "reagate-standalone",
  //             descriptiveName: "ReaGate (ReaPlugs Edition)",
  //             pluginFormatName: "VST",
  //             category: "Effect",
  //             manufacturerName: "Cockos",
  //             version: "1.1.0.0",
  //             fileOrIdentifier:
  //               "C:\\Program Files\\Steinberg\\VstPlugins\\ReaPlugs\\reagate-standalone.dll",
  //             id: 1919248244,
  //             numInputChannels: 4,
  //             numOutputChannels: 2,
  //           },
  //         ],
  //       },
  //     });
  //     let services = configureServicesSingleton({
  //       auth: {
  //         token: store.getState().auth.token,
  //         endpoint: store.getState().settings.ducks.endpoints.auth,
  //       },
  //       graph: {
  //         token: store.getState().auth.token,
  //         endpoint: store.getState().settings.ducks.endpoints.graph,
  //       },
  //     });
  //     const mockAddNode = jest.fn();
  //     const mockUpdateGraph = jest.fn();
  //     const mockDescribePlugin = jest.fn();
  //     mockDescribePlugin.mockResolvedValue({
  //       plugin: { name: "reagate-standalone" },
  //     });
  //     mockUpdateGraph.mockResolvedValue({ body: { graph: {} } });
  //     services.audio.DescribePlugin = mockDescribePlugin;
  //     services.audio.AddNode = mockAddNode;
  //     services.graph.updateGraph = mockUpdateGraph;
  //     act(() => {
  //       render(
  //         <Harness
  //           store={store}
  //           persistor={persistor}
  //           services={services}
  //           extraProps={{ routerProps: { initialEntries: ["/graph"] } }}
  //         >
  //           <GraphEditor />
  //         </Harness>
  //       );
  //     });
  //     // const reactFlow = await screen.findByTestId("graph");
  //     const draggableNode = await screen.findByTestId("draggable-node-" + nodeID);
  //     const dropArea = await screen.findByTestId("react-flow-drop");
  //     expect(draggableNode).toBeInTheDocument();
  //     expect(dropArea).toBeInTheDocument();
  //     const setData = jest.fn();
  //     const getData = jest.fn();
  //     await act(async () => {

  //       fireEvent.mouseDown(draggableNode);
  //       fireEvent.mouseUp(dropArea);
  //       //   const dragStartEvent = createEvent.dragStart(draggableNode);
  //       //   Object.assign(dragStartEvent, {
  //       //     dataTransfer: {
  //       //       setData: setData,
  //       //       effectAllowed: "move",
  //       //     },
  //       //   });

  //       //   const dropEvent = createEvent.drop(dropArea);
  //       //   Object.assign(dropEvent, {
  //       //     clientX: 1,
  //       //     clientY: 1,
  //       //     dataTransfer: {
  //       //       effectAllowed: "move",
  //       //       getData: getData,
  //       //     },
  //       //   });
  //       //   fireEvent(draggableNode, dragStartEvent);
  //       //   fireEvent(dropArea, dropEvent);
  //     });
  //     // expect(setData).toHaveBeenCalled();
  //     // expect(getData).toHaveBeenCalled();
  //     expect(store.getState().graph.editGraph.nodes[2].position).toStrictEqual({
  //       x: 1,
  //       y: 1,
  //     });
  //     // expect(mockDescribePlugin).toHaveBeenCalled();
  //     // expect(mockAddNode).toHaveBeenCalled();
  //   });
});
