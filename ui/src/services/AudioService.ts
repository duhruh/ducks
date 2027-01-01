import { generateId } from "../core/utils";
import type { DucksStreamCallbacks } from "../types/ducksApi";
import type {
  AudioAppInfo,
  AudioDevice,
  AudioGraphProto,
  MicCheckAction,
  MicCheckResponse,
  MidiEventResponse,
  MixerMetersResponse,
  MixerState,
  NodeMetersResponse,
  PluginInfo,
  RouteAppToDeviceResponse,
  SetSystemDefaultAudioDeviceResponse,
  SystemDefaultAudioDevices,
  SystemDefaultAudioRole,
  VirtualDriverStatus,
} from "../types/models";

interface StreamEntry<T> {
  id: string | null;
  cancel: (() => void) | null;
  callbacks: DucksStreamCallbacks<T>;
}

export interface SpectrumData {
  data: number[];
}

export interface EditPluginData {
  nodeId: string;
  plugin: PluginInfo;
}

class AudioService {
  private spectrumStream: StreamEntry<SpectrumData> = {
    id: null,
    cancel: null,
    callbacks: {},
  };

  private editPluginStream: StreamEntry<EditPluginData> = {
    id: null,
    cancel: null,
    callbacks: {},
  };

  private mixerMetersStream: StreamEntry<MixerMetersResponse> = {
    id: null,
    cancel: null,
    callbacks: {},
  };

  private midiEventsStream: StreamEntry<MidiEventResponse> = {
    id: null,
    cancel: null,
    callbacks: {},
  };

  initialize = async (endpoint: string): Promise<void> => {
    if (!window.ducksApi) {
      throw new Error("Electron bridge (ducksApi) is unavailable");
    }
    const result = await window.ducksApi.audio.initialize(endpoint);
    if (!result.ok) {
      throw new Error(result.error?.message ?? "Failed to initialize audio client");
    }
  };

  ListAudioDevices = (filter: Record<string, unknown> = {}) => {
    return this._call<{ devices: AudioDevice[] }>(filter, "ListAudioDevices");
  };

  SetAudioDevice = (request: { input?: Partial<AudioDevice>; output?: Partial<AudioDevice> } = {}) => {
    return this._call<{ error?: { reason: string } }>(request, "SetAudioDevice");
  };

  CurrentAudioDevice = (request: Record<string, unknown> = {}) => {
    return this._call<{ device: AudioDevice }>(request, "CurrentAudioDevice");
  };

  ListPlugins = (request: { forceRescan?: boolean } = {}) => {
    return this._call<{ plugins: PluginInfo[] }>(request, "ListPlugins");
  };

  CreateGraph = (request: { graph: AudioGraphProto }) => {
    return this._call<{ graph: AudioGraphProto }>(request, "CreateGraph");
  };

  EnableGraph = (request: { graph: { id: string } }) => {
    return this._call<Record<string, never>>(request, "EnableGraph");
  };

  DescribePlugin = (request: { name: string }) => {
    return this._call<{ plugin: PluginInfo }>(request, "DescribePlugin");
  };

  DoneEditPlugin = (): void => {
    if (this.editPluginStream.cancel) {
      this.editPluginStream.cancel();
      this.editPluginStream.cancel = null;
    }
    this.editPluginStream.id = null;
  };

  EditPlugin = (request: { nodeId: string; position: { x: number; y: number } }): void => {
    if (!window.ducksApi) {
      return;
    }
    this.DoneEditPlugin();
    const id = generateId();
    this.editPluginStream.id = id;
    this.editPluginStream.cancel = window.ducksApi.audio.startStream<EditPluginData>(
      "EditPlugin",
      request,
      id,
      this.editPluginStream.callbacks
    );
  };

  AddNode = (request: Record<string, unknown> = {}) => {
    return this._call(request, "AddNode");
  };

  DeleteNode = (request: Record<string, unknown> = {}) => {
    return this._call(request, "DeleteNode");
  };

  AddConnection = (request: Record<string, unknown> = {}) => {
    return this._call(request, "AddConnection");
  };

  DeleteConnection = (request: Record<string, unknown> = {}) => {
    return this._call(request, "DeleteConnection");
  };

  ListGraphs = (request: Record<string, unknown> = {}) => {
    return this._call<{ graphs: AudioGraphProto[] }>(request, "ListGraphs");
  };

  GetCurrentGraph = (request: Record<string, unknown> = {}) => {
    return this._call<{ graph: AudioGraphProto }>(request, "GetCurrentGraph");
  };

  StopGraph = (request: Record<string, unknown> = {}) => {
    return this._call(request, "StopGraph");
  };

  SetMasterGain = (val: number) => {
    return this.SetPluginParameter({
      nodeId: "__MASTER_GAIN__",
      parameter: { name: "Gain", value: val },
    });
  };

  SetPluginParameter = (request: Record<string, unknown> = {}) => {
    return this._call(request, "SetPluginParameter");
  };

  ListAudioApps = (request: Record<string, unknown> = {}) => {
    return this._call<{ apps: AudioAppInfo[] }>(request, "ListAudioApps");
  };

  SetMixerState = (request: { state: MixerState }) => {
    return this._call<{ state: MixerState; error?: { reason: string } }>(
      request as unknown as Record<string, unknown>,
      "SetMixerState"
    );
  };

  GetMixerState = (request: Record<string, unknown> = {}) => {
    return this._call<{ state: MixerState }>(request, "GetMixerState");
  };

  registerMixerMeterCallbacks = (
    callbacks: DucksStreamCallbacks<MixerMetersResponse>
  ): void => {
    this.mixerMetersStream.callbacks = {
      ...this.mixerMetersStream.callbacks,
      ...callbacks,
    };
  };

  StreamMixerMetersStop = (): void => {
    if (this.mixerMetersStream.cancel) {
      this.mixerMetersStream.cancel();
      this.mixerMetersStream.cancel = null;
    }
    this.mixerMetersStream.id = null;
  };

  StreamMixerMeters = (request: Record<string, unknown> = {}): void => {
    if (!window.ducksApi) {
      return;
    }
    this.StreamMixerMetersStop();
    const id = generateId();
    this.mixerMetersStream.id = id;
    this.mixerMetersStream.cancel =
      window.ducksApi.audio.startStream<MixerMetersResponse>(
        "StreamMixerMeters",
        request,
        id,
        this.mixerMetersStream.callbacks
      );
  };

  registerMidiEventCallbacks = (
    callbacks: DucksStreamCallbacks<MidiEventResponse>
  ): void => {
    this.midiEventsStream.callbacks = {
      ...this.midiEventsStream.callbacks,
      ...callbacks,
    };
  };

  StreamMidiEventsStop = (): void => {
    if (this.midiEventsStream.cancel) {
      this.midiEventsStream.cancel();
      this.midiEventsStream.cancel = null;
    }
    this.midiEventsStream.id = null;
  };

  StreamMidiEvents = (request: Record<string, unknown> = {}): void => {
    if (!window.ducksApi) {
      return;
    }
    this.StreamMidiEventsStop();
    const id = generateId();
    this.midiEventsStream.id = id;
    this.midiEventsStream.cancel =
      window.ducksApi.audio.startStream<MidiEventResponse>(
        "StreamMidiEvents",
        request,
        id,
        this.midiEventsStream.callbacks
      );
  };

  GetNodeMeters = (request: { graphId?: string } = {}) => {
    return this._call<NodeMetersResponse>(
      request as unknown as Record<string, unknown>,
      "GetNodeMeters"
    );
  };

  MicCheckControl = (request: { action: MicCheckAction }) => {
    return this._call<MicCheckResponse>(
      request as unknown as Record<string, unknown>,
      "MicCheckControl"
    );
  };

  PlaySoundboardClip = (request: {
    clipId: string;
    filePath: string;
    volume: number;
  }) => {
    return this._call<{ error?: { reason: string } }>(
      request as unknown as Record<string, unknown>,
      "PlaySoundboardClip"
    );
  };

  StopSoundboardClips = (request: { clipId?: string } = {}) => {
    return this._call<Record<string, never>>(
      request as unknown as Record<string, unknown>,
      "StopSoundboardClips"
    );
  };

  RouteAppToDevice = (request: { pid: number; deviceName: string }) => {
    return this._call<RouteAppToDeviceResponse>(
      request as unknown as Record<string, unknown>,
      "RouteAppToDevice"
    );
  };

  GetSystemDefaultAudioDevices = (request: Record<string, unknown> = {}) => {
    return this._call<SystemDefaultAudioDevices>(
      request,
      "GetSystemDefaultAudioDevices"
    );
  };

  SetSystemDefaultAudioDevice = (request: {
    role: SystemDefaultAudioRole;
    deviceName: string;
  }) => {
    return this._call<SetSystemDefaultAudioDeviceResponse>(
      request as unknown as Record<string, unknown>,
      "SetSystemDefaultAudioDevice"
    );
  };

  GetVirtualDriverStatus = (request: Record<string, unknown> = {}) => {
    return this._call<VirtualDriverStatus>(request, "GetVirtualDriverStatus");
  };

  registerStreamCallbacks = (callbacks: DucksStreamCallbacks<SpectrumData>): void => {
    this.spectrumStream.callbacks = {
      ...this.spectrumStream.callbacks,
      ...callbacks,
    };
  };

  registerEditPluginStreams = (callbacks: DucksStreamCallbacks<EditPluginData>): void => {
    this.editPluginStream.callbacks = {
      ...this.editPluginStream.callbacks,
      ...callbacks,
    };
  };

  SpectrumAnalyserStop = (): void => {
    if (this.spectrumStream.cancel) {
      this.spectrumStream.cancel();
      this.spectrumStream.cancel = null;
    }
    this.spectrumStream.id = null;
  };

  SpectrumAnalyser = (request: Record<string, unknown> = {}): void => {
    if (!window.ducksApi) {
      return;
    }
    this.SpectrumAnalyserStop();
    const id = generateId();
    this.spectrumStream.id = id;
    this.spectrumStream.cancel = window.ducksApi.audio.startStream<SpectrumData>(
      "SpectrumAnalyser",
      request,
      id,
      this.spectrumStream.callbacks
    );
  };

  private _call = async <T = unknown>(
    request: Record<string, unknown>,
    rpc: string
  ): Promise<T> => {
    if (!window.ducksApi) {
      throw new Error("Electron bridge (ducksApi) is unavailable");
    }
    const { error, response } = await window.ducksApi.audio.call<T>(rpc, request);
    if (error) {
      throw new Error(`${error.code}: ${error.message}`);
    }
    return response as T;
  };
}

export default AudioService;
