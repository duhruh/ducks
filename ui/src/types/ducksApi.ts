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

export interface EngineDefaults {
  exe: string;
  configPath: string;
  isBundled: boolean;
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
    getDefaults?: () => Promise<EngineDefaults>;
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
}

declare global {
  interface Window {
    ducksApi?: DucksApi;
  }
}

export {};
