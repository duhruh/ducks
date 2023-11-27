import { fireEvent, render } from "@testing-library/react";
import DuckSettings from "./DuckSettings";

describe("DuckSettings", () => {
  test("renders", async () => {
    const settings = {
      ducks: {
        exe: "",
        configPath: "",
      },
    };
    const ducks = {};
    const onDucksLogAdded = jest.fn();
    const onClearDucksLogs = jest.fn();
    const onStart = jest.fn();
    const onStop = jest.fn();
    const onRestart = jest.fn();
    const updateProcessConfig = jest.fn();
    const initializeClient = jest.fn();
    const onSetExe = jest.fn();
    const onSetEndpoint = jest.fn();
    const { container } = render(
      <DuckSettings
        settings={settings}
        ducks={ducks}
        onDucksLogAdded={onDucksLogAdded}
        onClearDucksLogs={onClearDucksLogs}
        onStart={onStart}
        onStop={onStop}
        onRestart={onRestart}
        updateProcessConfig={updateProcessConfig}
        initializeClient={initializeClient}
        onSetExe={onSetExe}
        onSetEndpoint={onSetEndpoint}
      />
    );

    expect(container).toBeInTheDocument();
  });

  test("saves config", async () => {
    const settings = {
      ducks: {
        exe: "",
        configPath: "",
        isRunning: false,
      },
    };
    const ducks = {};
    const onDucksLogAdded = jest.fn();
    const onClearDucksLogs = jest.fn();
    const onStart = jest.fn();
    const onStop = jest.fn();
    const onRestart = jest.fn();
    const updateProcessConfig = jest.fn();
    const initializeClient = jest.fn();
    const onSetExe = jest.fn();
    const onSetEndpoint = jest.fn();
    const { getByTestId } = render(
      <DuckSettings
        settings={settings}
        ducks={ducks}
        onDucksLogAdded={onDucksLogAdded}
        onClearDucksLogs={onClearDucksLogs}
        onStart={onStart}
        onStop={onStop}
        onRestart={onRestart}
        updateProcessConfig={updateProcessConfig}
        initializeClient={initializeClient}
        onSetExe={onSetExe}
        onSetEndpoint={onSetEndpoint}
      />
    );
    const button = getByTestId("save-ducks-config-button");
    expect(button).toBeInTheDocument();

    fireEvent.click(button);
    expect(updateProcessConfig).toHaveBeenCalled();
  });

  test("saves config and initializes client", async () => {
    const settings = {
      ducks: {
        exe: "",
        configPath: "",
      },
    };
    const ducks = { isRunning: true };
    const onDucksLogAdded = jest.fn();
    const onClearDucksLogs = jest.fn();
    const onStart = jest.fn();
    const onStop = jest.fn();
    const onRestart = jest.fn();
    const updateProcessConfig = jest.fn();
    const initializeClient = jest.fn();
    const onSetExe = jest.fn();
    const onSetEndpoint = jest.fn();
    const { getByTestId } = render(
      <DuckSettings
        settings={settings}
        ducks={ducks}
        onDucksLogAdded={onDucksLogAdded}
        onClearDucksLogs={onClearDucksLogs}
        onStart={onStart}
        onStop={onStop}
        onRestart={onRestart}
        updateProcessConfig={updateProcessConfig}
        initializeClient={initializeClient}
        onSetExe={onSetExe}
        onSetEndpoint={onSetEndpoint}
      />
    );
    const button = getByTestId("save-ducks-config-button");
    expect(button).toBeInTheDocument();

    fireEvent.click(button);
    expect(updateProcessConfig).toHaveBeenCalled();
    expect(initializeClient).toHaveBeenCalled();
  });

  test("start ducks button", async () => {
    const settings = {
      ducks: {
        exe: "",
        configPath: "",
      },
    };
    const ducks = { isRunning: false };
    const onDucksLogAdded = jest.fn();
    const onClearDucksLogs = jest.fn();
    const onStart = jest.fn();
    const onStop = jest.fn();
    const onRestart = jest.fn();
    const updateProcessConfig = jest.fn();
    const initializeClient = jest.fn();
    const onSetExe = jest.fn();
    const onSetEndpoint = jest.fn();
    const { getByTestId } = render(
      <DuckSettings
        settings={settings}
        ducks={ducks}
        onDucksLogAdded={onDucksLogAdded}
        onClearDucksLogs={onClearDucksLogs}
        onStart={onStart}
        onStop={onStop}
        onRestart={onRestart}
        updateProcessConfig={updateProcessConfig}
        initializeClient={initializeClient}
        onSetExe={onSetExe}
        onSetEndpoint={onSetEndpoint}
      />
    );
    const button = getByTestId("start-ducks-button");
    expect(button).toBeInTheDocument();

    fireEvent.click(button);
    expect(updateProcessConfig).toHaveBeenCalled();
    expect(onStart).toHaveBeenCalled();
  });

  test("stop ducks button", async () => {
    const settings = {
      ducks: {
        exe: "",
        configPath: "",
        logs: [],
      },
    };
    const ducks = { isRunning: false, isStarted: true };
    const onDucksLogAdded = jest.fn();
    const onClearDucksLogs = jest.fn();
    const onStart = jest.fn();
    const onStop = jest.fn();
    const onRestart = jest.fn();
    const updateProcessConfig = jest.fn();
    const initializeClient = jest.fn();
    const onSetExe = jest.fn();
    const onSetEndpoint = jest.fn();
    const { getByTestId } = render(
      <DuckSettings
        settings={settings}
        ducks={ducks}
        onDucksLogAdded={onDucksLogAdded}
        onClearDucksLogs={onClearDucksLogs}
        onStart={onStart}
        onStop={onStop}
        onRestart={onRestart}
        updateProcessConfig={updateProcessConfig}
        initializeClient={initializeClient}
        onSetExe={onSetExe}
        onSetEndpoint={onSetEndpoint}
      />
    );
    const button = getByTestId("stop-ducks-button");
    expect(button).toBeInTheDocument();

    fireEvent.click(button);
    expect(onStop).toHaveBeenCalled();
  });

  test("restart ducks button", async () => {
    const settings = {
      ducks: {
        exe: "",
        configPath: "",
        logs: [],
      },
    };
    const ducks = { isRunning: false, isStarted: true };
    const onDucksLogAdded = jest.fn();
    const onClearDucksLogs = jest.fn();
    const onStart = jest.fn();
    const onStop = jest.fn();
    const onRestart = jest.fn();
    const updateProcessConfig = jest.fn();
    const initializeClient = jest.fn();
    const onSetExe = jest.fn();
    const onSetEndpoint = jest.fn();
    const { getByTestId } = render(
      <DuckSettings
        settings={settings}
        ducks={ducks}
        onDucksLogAdded={onDucksLogAdded}
        onClearDucksLogs={onClearDucksLogs}
        onStart={onStart}
        onStop={onStop}
        onRestart={onRestart}
        updateProcessConfig={updateProcessConfig}
        initializeClient={initializeClient}
        onSetExe={onSetExe}
        onSetEndpoint={onSetEndpoint}
      />
    );
    const button = getByTestId("restart-ducks-button");
    expect(button).toBeInTheDocument();

    fireEvent.click(button);
    expect(onRestart).toHaveBeenCalled();
  });

  test("clear logs button", async () => {
    const settings = {
      ducks: {
        exe: "",
        configPath: "",
        logs: ["some log message"],
      },
    };
    const ducks = { isRunning: false, isStarted: true };
    const onDucksLogAdded = jest.fn();
    const onClearDucksLogs = jest.fn();
    const onStart = jest.fn();
    const onStop = jest.fn();
    const onRestart = jest.fn();
    const updateProcessConfig = jest.fn();
    const initializeClient = jest.fn();
    const onSetExe = jest.fn();
    const onSetEndpoint = jest.fn();
    const { getByTestId } = render(
      <DuckSettings
        settings={settings}
        ducks={ducks}
        onDucksLogAdded={onDucksLogAdded}
        onClearDucksLogs={onClearDucksLogs}
        onStart={onStart}
        onStop={onStop}
        onRestart={onRestart}
        updateProcessConfig={updateProcessConfig}
        initializeClient={initializeClient}
        onSetExe={onSetExe}
        onSetEndpoint={onSetEndpoint}
      />
    );
    const button = getByTestId("clear-ducks-log-button");
    expect(button).toBeInTheDocument();

    fireEvent.click(button);
    expect(onClearDucksLogs).toHaveBeenCalled();
  });

  test("change exe path", async () => {
    const settings = {
      ducks: {
        exe: "",
        configPath: "",
        logs: ["some log message"],
      },
    };
    const ducks = { isRunning: false, isStarted: true };
    const onDucksLogAdded = jest.fn();
    const onClearDucksLogs = jest.fn();
    const onStart = jest.fn();
    const onStop = jest.fn();
    const onRestart = jest.fn();
    const updateProcessConfig = jest.fn();
    const initializeClient = jest.fn();
    const onSetExe = jest.fn();
    const onSetEndpoint = jest.fn();
    const { getByTestId } = render(
      <DuckSettings
        settings={settings}
        ducks={ducks}
        onDucksLogAdded={onDucksLogAdded}
        onClearDucksLogs={onClearDucksLogs}
        onStart={onStart}
        onStop={onStop}
        onRestart={onRestart}
        updateProcessConfig={updateProcessConfig}
        initializeClient={initializeClient}
        onSetExe={onSetExe}
        onSetEndpoint={onSetEndpoint}
      />
    );
    const textbox = getByTestId("ducks-exe-path");
    expect(textbox).toBeInTheDocument();

    fireEvent.change(textbox.querySelector("input"), {
      target: { value: "some/path" },
    });
    expect(onSetExe).toHaveBeenCalled();
  });

  test("change exe config path", async () => {
    const settings = {
      ducks: {
        exe: "",
        configPath: "",
        logs: ["some log message"],
      },
    };
    const ducks = { isRunning: false, isStarted: true };
    const onDucksLogAdded = jest.fn();
    const onClearDucksLogs = jest.fn();
    const onStart = jest.fn();
    const onStop = jest.fn();
    const onRestart = jest.fn();
    const updateProcessConfig = jest.fn();
    const initializeClient = jest.fn();
    const onSetExe = jest.fn();
    const onSetEndpoint = jest.fn();
    const onSetConfigPath = jest.fn();
    const { getByTestId } = render(
      <DuckSettings
        settings={settings}
        ducks={ducks}
        onDucksLogAdded={onDucksLogAdded}
        onClearDucksLogs={onClearDucksLogs}
        onStart={onStart}
        onStop={onStop}
        onRestart={onRestart}
        updateProcessConfig={updateProcessConfig}
        initializeClient={initializeClient}
        onSetExe={onSetExe}
        onSetEndpoint={onSetEndpoint}
        onSetConfigPath={onSetConfigPath}
      />
    );
    const textbox = getByTestId("ducks-exe-config-path");
    expect(textbox).toBeInTheDocument();

    fireEvent.change(textbox.querySelector("input"), {
      target: { value: "some/path" },
    });
    expect(onSetConfigPath).toHaveBeenCalled();
  });

  test("change server address", async () => {
    const settings = {
      ducks: {
        exe: "",
        configPath: "",
        logs: ["some log message"],
      },
    };
    const ducks = { isRunning: false, isStarted: true };
    const onDucksLogAdded = jest.fn();
    const onClearDucksLogs = jest.fn();
    const onStart = jest.fn();
    const onStop = jest.fn();
    const onRestart = jest.fn();
    const updateProcessConfig = jest.fn();
    const initializeClient = jest.fn();
    const onSetExe = jest.fn();
    const onSetEndpoint = jest.fn();
    const onSetConfigPath = jest.fn();
    const { getByTestId } = render(
      <DuckSettings
        settings={settings}
        ducks={ducks}
        onDucksLogAdded={onDucksLogAdded}
        onClearDucksLogs={onClearDucksLogs}
        onStart={onStart}
        onStop={onStop}
        onRestart={onRestart}
        updateProcessConfig={updateProcessConfig}
        initializeClient={initializeClient}
        onSetExe={onSetExe}
        onSetEndpoint={onSetEndpoint}
        onSetConfigPath={onSetConfigPath}
      />
    );
    const textbox = getByTestId("ducks-server-address");
    expect(textbox).toBeInTheDocument();

    fireEvent.change(textbox.querySelector("input"), {
      target: { value: "some/path" },
    });
    expect(onSetEndpoint).toHaveBeenCalled();
  });
});
