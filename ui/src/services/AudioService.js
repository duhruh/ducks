import { v4 as uuid } from "uuid";

const ipcRenderer = window.require("electron").ipcRenderer;

class AudioService {
  constructor() {
    this.streams = {
      spectrum: this._generateDefaultStreamObject(),
      editPlugin: this._generateDefaultStreamObject(),
    };
  }
  _generateDefaultStreamObject = () => ({
    id: null,
    response: Function.prototype,
    end: Function.prototype,
    error: Function.prototype,
    status: Function.prototype,
  });

  /**
   * Initializes the backend client with the url of the audio server
   * @param {string} endpoint
   */
  initialize = (endpoint) => {
    ipcRenderer.send("ducks.initialize", { endpoint });
  };
  ListAudioDevices = (filter = {}) => {
    return this._call(filter, "ListAudioDevices");
  };

  SetAudioDevice = (request = {}) => {
    return this._call(request, "SetAudioDevice");
  };

  CurrentAudioDevice = (request = {}) => {
    return this._call(request, "CurrentAudioDevice");
  };

  ListPlugins = (request = {}) => {
    return this._call(request, "ListPlugins");
  };

  CreateGraph = (request = {}) => {
    return this._call(request, "CreateGraph");
  };

  EnableGraph = (request = {}) => {
    return this._call(request, "EnableGraph");
  };

  DescribePlugin = (request = {}) => {
    return this._call(request, "DescribePlugin");
  };

  DoneEditPlugin = () => {
    const { id } = this.streams.editPlugin;
    if (id === null) {
      return;
    }

    ipcRenderer.send(id);

    this._removeStreamListeners(id, this.streams.editPlugin);

    this.streams.editPlugin.id = null;
  };

  EditPlugin = (request = {}) => {
    const id = uuid();
    this.streams.editPlugin.id = id;

    this._addStreamListeners(id, this.streams.editPlugin);

    ipcRenderer.send("ducks.stream", {
      rpc: "EditPlugin",
      request: request,
      id,
    });
  };

  AddNode = (request = {}) => {
    return this._call(request, "AddNode");
  };

  DeleteNode = (request = {}) => {
    return this._call(request, "DeleteNode");
  };

  AddConnection = (request = {}) => {
    return this._call(request, "AddConnection");
  };

  DeleteConnection = (request = {}) => {
    return this._call(request, "DeleteConnection");
  };

  ListGraphs = (request = {}) => {
    return this._call(request, "ListGraphs");
  };

  GetCurrentGraph = (request = {}) => {
    return this._call(request, "GetCurrentGraph");
  };

  StopGraph = (request = {}) => {
    return this._call(request, "StopGraph");
  };

  SetMasterGain = (val) => {
    return this.SetPluginParameter({
      nodeId: "__MASTER_GAIN__",
      parameter: { name: "Gain", value: val },
    });
  };

  SetPluginParameter = (request = {}) => {
    return this._call(request, "SetPluginParameter");
  };

  registerStreamCallbacks = (callbacks = {}) => {
    this.streams.spectrum = {
      ...this.streams.spectrum,
      ...callbacks,
    };
  };

  registerEditPluginStreams = (callbacks = {}) => {
    this.streams.editPlugin = {
      ...this.streams.editPlugin,
      ...callbacks,
    };
  };

  SpectrumAnalyserStop = () => {
    const { id } = this.streams.spectrum;
    if (id === null) {
      return;
    }
    ipcRenderer.send(id);

    this._removeStreamListeners(id, this.streams.spectrum);

    this.streams.spectrum.id = null;
  };
  SpectrumAnalyser = (request = {}) => {
    const id = uuid();
    this.streams.spectrum.id = id;

    this._addStreamListeners(id, this.streams.spectrum);

    ipcRenderer.send("ducks.stream", {
      rpc: "SpectrumAnalyser",
      request: request,
      id,
    });
  };

  _removeStreamListeners = (id, listeners) => {
    ipcRenderer.removeListener(
      "ducks.stream.response[" + id + "]",
      listeners.response
    );
    ipcRenderer.removeListener(
      "ducks.stream.response.end[" + id + "]",
      listeners.end
    );
    ipcRenderer.removeListener(
      "ducks.stream.response.error[" + id + "]",
      listeners.error
    );
    ipcRenderer.removeListener(
      "ducks.stream.response.status[" + id + "]",
      listeners.status
    );
  };
  _addStreamListeners = (id, listeners) => {
    ipcRenderer.on("ducks.stream.response[" + id + "]", listeners.response);
    ipcRenderer.on("ducks.stream.response.end[" + id + "]", listeners.end);
    ipcRenderer.on("ducks.stream.response.error[" + id + "]", listeners.error);
    ipcRenderer.on(
      "ducks.stream.response.status[" + id + "]",
      listeners.status
    );
  };

  _call = (request = {}, rpc) => {
    return new Promise((resolve, reject) => {
      const requestId = uuid();

      ipcRenderer.on(requestId, (event, { error, response }) => {
        ipcRenderer.removeAllListeners(requestId);

        if (typeof error !== "undefined" && error !== null) {
          reject(error);
        }

        resolve(response);
      });

      ipcRenderer.send("ducks.call", {
        rpc: rpc,
        request: request,
        id: requestId,
      });
    });
  };
}

export default AudioService;
