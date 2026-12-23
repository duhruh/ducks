import type { KeyBinding } from "../types/models";
import AudioService from "./AudioService";
import AuthService from "./AuthService";
import GraphService from "./GraphService";
import NativeKeybindService from "./NativeKeybindService";
import ProcessRunner from "./ProcessRunner";
import WindowService from "./WindowService";

export interface Services {
  audio: AudioService;
  processRunner: ProcessRunner;
  window: WindowService;
  auth: AuthService;
  graph: GraphService;
  keybinding: NativeKeybindService;
}

export interface EndpointOptions {
  endpoint: string;
  token: string;
}

export interface ServiceOptions {
  auth: EndpointOptions;
  graph: EndpointOptions;
  keybindings: Record<string, KeyBinding>;
}

export const configureServices = (opts: ServiceOptions): Services => ({
  auth: new AuthService(opts.auth.endpoint, opts.auth.token),
  graph: new GraphService(opts.graph.endpoint, opts.graph.token),
  keybinding: new NativeKeybindService(opts.keybindings),
  audio: new AudioService(),
  processRunner: new ProcessRunner(),
  window: new WindowService(),
});

export default configureServices;
