import AudioService from "./AudioService";
import AuthService from "./AuthService";
import GraphService from "./GraphService";
import NativeKeybindService from "./NativeKeybindService";
import ProcessRunner from "./ProcessRunner";
import WindowService from "./WindowService";

interface Services {
  audio: AudioService;
  processRunner: ProcessRunner;
  window: WindowService;
  auth: AuthService;
  graph: GraphService;
  keybinding: NativeKeybindService;
}

interface EndpointOptions {
  endpoint: string;
  token: string;
}
interface AuthEndpointOpts extends EndpointOptions {}
interface GraphEndpointOpts extends EndpointOptions {}

interface ServiceOptions {
  auth: AuthEndpointOpts;
  graph: GraphEndpointOpts;
  keybindings: any;
}
const configureServices = (opts: ServiceOptions): Services => {
  return {
    auth: new AuthService(opts.auth.endpoint, opts.auth.token),
    graph: new GraphService(opts.graph.endpoint, opts.graph.token),
    keybinding: new NativeKeybindService(opts.keybindings),
    audio: new AudioService(),
    processRunner: new ProcessRunner(),
    window: new WindowService(),
  };
};

// let initialized = false;
// const configureServicesSingleton = (opts, reInitialize = false) => {
//   if (initialized && !reInitialize) {
//     return services;
//   }
//   initialized = true;
//   Object.assign(services, configureServices(opts));
//   return services;
// };

// export { services };

export default configureServices;
