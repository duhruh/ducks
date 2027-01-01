export interface DucksRpcError {
  code: string;
  message: string;
}

export interface DucksCallResult<T = unknown> {
  error: DucksRpcError | null;
  response: T | null;
}

export interface DucksStreamCallbacks<T = unknown> {
  onData?: (data: T) => void;
  onEnd?: () => void;
  onError?: (err: DucksRpcError) => void;
  onStatus?: (status: unknown) => void;
}

export interface SerializedKeyEvent {
  key: string;
  code: string;
  altKey: boolean;
  charCode: number;
  ctrlKey: boolean;
  keyCode: number;
  metaKey: boolean;
  shiftKey: boolean;
  which: number;
}

export interface NativeKeybindPayload {
  webEvents: SerializedKeyEvent[];
  uiohookEvent: {
    type: string;
    keycode: number;
    rawcode: number;
    keychar: number;
    mask: number;
    time: number;
    altKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
    metaKey: boolean;
  };
}

export type EngineVariant = "juce" | "native";

export interface EngineDefaults {
  exe: string;
  configPath: string;
  isBundled?: boolean;
  engines?: {
    juce?: string;
    native?: string;
    activeDefault?: EngineVariant;
  };
}

export type UpdatePhase =
  | "idle"
  | "checking"
  | "available"
  | "downloading"
  | "ready"
  | "installing"
  | "up-to-date"
  | "error";

export interface UpdateStatus {
  phase: UpdatePhase;
  currentVersion: string;
  targetVersion?: string;
  progress?: number;
  message: string;
  error?: string;
  isSimulated?: boolean;
  isManagedInstall?: boolean;
}

export interface UpdateCheckResult {
  updateAvailable: boolean;
  version?: string;
  status?: UpdateStatus;
  error?: string;
}

export type PluginInstallMethod = "archive" | "external";

export interface CatalogPlugin {
  slug: string;
  name: string;
  author: string;
  version: string;
  description: string;
  license: string;
  type: string;
  tags: string[];
  url: string;
  image: string;
  date: string;
  changes: string;
  downloads: number;
  verified: boolean;
  installMethod: PluginInstallMethod;
  downloadUrl: string;
  sha256: string;
  size: number;
}

export interface InstalledPluginRecord {
  slug: string;
  name: string;
  version: string;
  installedAt: string;
  installDir: string;
  bundlePaths: string[];
}

export type PluginStoreProgressPhase =
  | "downloading"
  | "verifying"
  | "extracting"
  | "probing"
  | "installing"
  | "installed"
  | "uninstalling"
  | "error";

export interface PluginStoreProgress {
  slug: string;
  phase: PluginStoreProgressPhase;
  progress?: number;
  message: string;
  error?: string;
}

export interface PluginCatalogResponse {
  plugins: CatalogPlugin[];
  installed: Record<string, InstalledPluginRecord>;
  fetchedAt: number;
  fromCache: boolean;
  warning?: string;
  managedDir?: string;
}

export interface TrayPresetOption {
  id: string;
  name: string;
}

export interface TrayEngineState {
  isStarted: boolean;
  isRunning: boolean;
  deviceName: string;
  sampleRate: number;
  activeGraphId: string;
  isMuted?: boolean;
  isFxBypassed?: boolean;
  mixerEnabled?: boolean;
  peakDb?: number;
  presets?: TrayPresetOption[];
}

export interface VirtualDriverInstallerStatus {
  ok: boolean;
  driverInstalled: boolean;
  deviceNodePresent: boolean;
  deviceStatus: number;
  problemCode: number;
  testSigningEnabled: boolean;
  secureBootEnabled: boolean;
  isElevated: boolean;
  packageFound: boolean;
  packageSignature: "microsoft" | "test" | "unsigned" | "missing";
  infPath?: string;
  endpoints: string[];
  message?: string;
}

export interface VirtualDriverActionResult {
  ok: boolean;
  code: string;
  message: string;
  rebootRequired?: boolean;
  win32Error?: number;
}

export interface DucksApi {
  platform: {
    getPlatform: () => string;
  };
  files?: {
    getPathForFile: (file: File) => string;
  };
  window: {
    close: () => void;
    minimize: () => void;
    maximize: () => Promise<{ state: "maximized" | "restored" }>;
    getPosition: () => [number, number];
    onMaximized: (cb: () => void) => () => void;
    onRestored: (cb: () => void) => () => void;
  };
  audio: {
    initialize: (endpoint: string) => Promise<{ ok: boolean; error?: DucksRpcError }>;
    call: <T = unknown>(rpc: string, request?: unknown) => Promise<DucksCallResult<T>>;
    startStream: <T = unknown>(
      rpc: string,
      request: unknown,
      id: string,
      callbacks?: DucksStreamCallbacks<T>
    ) => () => void;
  };
  process: {
    start: (exe: string, args?: string[]) => void;
    kill: () => void;
    isRunning: () => boolean;
    getDefaults?: () => EngineDefaults;
    onStdout: (cb: (line: string) => void) => () => void;
    onStderr: (cb: (line: string) => void) => () => void;
    onExit: (cb: (code: number | null) => void) => () => void;
  };
  keybinding: {
    register: (key: number[], events: SerializedKeyEvent[]) => void;
    unregister: (key: number[]) => void;
    unregisterAll: () => void;
    onEvent: (cb: (payload: NativeKeybindPayload) => void) => () => void;
  };
  updater?: {
    getVersion: () => Promise<string>;
    getStatus: () => Promise<UpdateStatus>;
    check: () => Promise<UpdateCheckResult>;
    download: () => Promise<UpdateStatus>;
    apply: () => Promise<void>;
    install: () => Promise<UpdateStatus | void>;
    previewSplash: () => Promise<void>;
    onStatus: (cb: (status: UpdateStatus) => void) => () => void;
    onProgress: (cb: (payload: { progress: number }) => void) => () => void;
  };
  pluginStore?: {
    fetchCatalog: (options?: { forceRefresh?: boolean }) => Promise<PluginCatalogResponse>;
    getInstalled: () => Promise<Record<string, InstalledPluginRecord>>;
    install: (slug: string) => Promise<InstalledPluginRecord>;
    uninstall: (slug: string) => Promise<Record<string, InstalledPluginRecord>>;
    openPluginsFolder: () => Promise<string>;
    openExternal: (url: string) => Promise<{ ok: boolean }>;
    onProgress: (cb: (event: PluginStoreProgress) => void) => () => void;
  };
  tray?: {
    getState: () => Promise<TrayEngineState>;
    syncState: (state: TrayEngineState) => void;
    toggleEngine: () => void;
    toggleMute?: () => void;
    toggleBypass?: () => void;
    selectPreset?: (presetId: string) => void;
    openMainWindow: () => void;
    quitApp: () => void;
    hidePopover: () => void;
    onStateChange: (cb: (state: TrayEngineState) => void) => () => void;
    onToggleEngineRequest: (cb: () => void) => () => void;
    onToggleMuteRequest?: (cb: () => void) => () => void;
    onToggleBypassRequest?: (cb: () => void) => () => void;
    onSelectPresetRequest?: (cb: (presetId: string) => void) => () => void;
  };
  app?: {
    getLoginItem: () => Promise<{ openAtLogin: boolean; startMinimized: boolean }>;
    setLoginItem: (options: {
      openAtLogin: boolean;
      startMinimized: boolean;
    }) => Promise<{ ok: boolean; error?: string }>;
    openWindowsSoundSettings?: (
      page?: "sound" | "apps-volume" | "legacy"
    ) => Promise<{ ok: boolean; error?: string }>;
    consumePendingDeepLink?: () => Promise<string | null>;
    onDeepLink?: (cb: (url: string) => void) => () => void;
  };
  virtualDriver?: {
    getStatus: () => Promise<VirtualDriverInstallerStatus>;
    install: () => Promise<VirtualDriverActionResult>;
    uninstall: () => Promise<VirtualDriverActionResult>;
  };
}

declare global {
  interface Window {
    ducksApi?: DucksApi;
  }
}

export {};
