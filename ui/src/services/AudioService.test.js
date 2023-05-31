import AudioService from "./AudioService";

describe("AudioService", () => {
  test("should initialize with an endpoint", () => {
    const a = new AudioService();
    const { send } = window.require("electron").ipcRenderer;

    a.initialize("something");
    expect(send).toHaveBeenCalled();
  });
  test("ListAudioDevices", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.ListAudioDevices({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });

  test("SetAudioDevice", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.SetAudioDevice({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });
  test("CurrentAudioDevice", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.CurrentAudioDevice({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });
  test("ListPlugins", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.ListPlugins({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });
  test("CreateGraph", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.CreateGraph({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });
  test("EnableGraph", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.EnableGraph({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });
  test("DescribePlugin", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.DescribePlugin({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });
  test("AddNode", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.AddNode({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });
  test("DeleteNode", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.DeleteNode({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });
  test("AddConnection", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.AddConnection({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });
  test("DeleteConnection", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.DeleteConnection({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });
  test("ListGraphs", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.ListGraphs({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });
  test("GetCurrentGraph", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.GetCurrentGraph({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });
  test("StopGraph", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.StopGraph({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });
  test("SetMasterGain", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.SetMasterGain({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });
  test("SetPluginParameter", () => {
    const a = new AudioService();
    const { on, send } = window.require("electron").ipcRenderer;

    const resolve = a.SetPluginParameter({});
    expect(on).toHaveBeenCalled();
    expect(send).toHaveBeenCalled();
    expect(resolve).toBeInstanceOf(Promise);
  });

  test("DoneEditPlugin - wont do anything if id is null", () => {
    const a = new AudioService();
    const { send, removeListener } = window.require("electron").ipcRenderer;

    a.DoneEditPlugin();
    expect(send).not.toHaveBeenCalled();
    expect(removeListener).not.toHaveBeenCalledTimes(4);
  });
  test("DoneEditPlugin ", () => {
    const a = new AudioService();
    a.streams.editPlugin.id = "hello";
    const { send, removeListener } = window.require("electron").ipcRenderer;

    a.DoneEditPlugin();
    expect(send).toHaveBeenCalled();
    expect(removeListener).toHaveBeenCalledTimes(4);
  });

  test("EditPlugin", () => {
    const a = new AudioService();

    const { send, on } = window.require("electron").ipcRenderer;

    a.EditPlugin();
    expect(send).toHaveBeenCalled();
    expect(on).toHaveBeenCalledTimes(4);
  });

  test("SpectrumAnalyserStop - wont do anything if id is null", () => {
    const a = new AudioService();

    const { send, removeListener } = window.require("electron").ipcRenderer;

    a.SpectrumAnalyserStop();
    expect(send).not.toHaveBeenCalled();
    expect(removeListener).not.toHaveBeenCalledTimes(4);
  });

  test("SpectrumAnalyserStop ", () => {
    const a = new AudioService();
    a.streams.spectrum.id = "something";
    const { send, removeListener } = window.require("electron").ipcRenderer;

    a.SpectrumAnalyserStop();
    expect(send).toHaveBeenCalled();
    expect(removeListener).toHaveBeenCalledTimes(4);
  });

  test("SpectrumAnalyser ", () => {
    const a = new AudioService();
    const { send, on } = window.require("electron").ipcRenderer;

    a.SpectrumAnalyser();
    expect(send).toHaveBeenCalled();
    expect(on).toHaveBeenCalledTimes(4);
  });
});
