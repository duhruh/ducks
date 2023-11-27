import AudioService from "./AudioService";
import AuthService from "./AuthService";
import GraphService from "./GraphService";
import NativeKeybindService from "./NativeKeybindService";
import ProcessRunner from "./ProcessRunner";
import WindowService from "./WindowService";

let services = {
  ducks: AudioService,
  audio: AudioService,
  processRunner: ProcessRunner,
  window: WindowService,
  auth: AuthService,
  graph: GraphService,
  keybinding: NativeKeybindService,
};

const configureServices = (opts) => {
  const audio = new AudioService();
  return {
    auth: new AuthService(opts.auth.endpoint, opts.auth.token),
    graph: new GraphService(opts.graph.endpoint, opts.graph.token),
    keybinding: new NativeKeybindService(opts.keybindings),
    ducks: audio,
    audio: audio,
    processRunner: new ProcessRunner(),
    window: new WindowService(),
  };
};

let initialized = false;
const configureServicesSingleton = (opts, reInitialize = false) => {
  if (initialized && !reInitialize) {
    return services;
  }
  initialized = true;
  Object.assign(services, configureServices(opts));
  return services;
};

export { services, configureServicesSingleton };

export default configureServices;
