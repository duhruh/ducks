# Ducks UI

The Ducks desktop client is built with **Electron 35**, **Vite 6**, **React 18**, **TypeScript 5 (strict)**, **MUI 6**, **Redux Toolkit 2**, **React Router 6 (`HashRouter`)**, and **`@xyflow/react` 12**, compiled and packaged entirely through **Bazel 8**.

## Architecture

- **Hardened Electron Main Process (`electron/`, `public/electron.js`)**:
  - Runs with `contextIsolation: true` and `nodeIntegration: false`.
  - Exposes a typed `window.ducksApi` bridge via `electron/preload.js` (no direct `window.require("electron")` in renderer code).
  - Registers IPC handlers and the `audio://` protocol (`protocol.handle` + `net.fetch`) once during `app.whenReady()`.
  - Proxies gRPC calls and server streams to the C++ audio engine (`electron/ducks.js`), resolving `audio.proto` in both dev and packaged builds (`electron/proto/audio.proto` -> `resources/proto/audio.proto`).
  - Manages the optional child audio engine process (`electron/spawner.js`) and terminates it cleanly on `before-quit` and `window-all-closed`.
- **Bazel-Compiled Native Keybindings (`third_party/javascript/uiohook/`)**:
  - Uses `libuiohook` 1.2.2 + `node-addon-api` (N-API) compiled into `uiohook.node` directly by Bazel.
  - ABI-stable across both `node.exe` and `electron.exe` via a custom Windows delay-load hook, eliminating `node-gyp` and Electron-version-specific headers.
  - `electron/keybinding.js` tracks shortcuts in a `Map` keyed by serialized key combo and stops the hook cleanly on quit.
- **Typed Renderer Services (`src/services/`)**:
  - `AudioService`: IPC wrapper around the audio engine gRPC proxy (unary calls + cancellable server streams).
  - `AuthService` & `GraphService`: typed `fetch` clients targeting the Go backend grpc-gateway REST API (default `http://127.0.0.1:8081`, configurable in Settings or via `VITE_AUTH_URL` / `VITE_GRAPH_URL`), sending `Authorization: Bearer <token>`.
  - `NativeKeybindService`, `ProcessRunner`, `WindowService`.
- **Security Note**: Plaintext passwords are never stored in Redux or `localStorage`. On JWT expiry, the user is signed out cleanly to re-authenticate.

## Screens

| Route | Screen | Description |
| --- | --- | --- |
| `/login` | Login / Register | Sign in or create an account against the sharing backend |
| `/dashboard` | Dashboard | Live HTML5 `<canvas>` FFT spectrum analyzer, local graph toggles, and master gain slider |
| `/graph` | Graph Editor | `@xyflow/react` 12 drag-and-drop VST3/VST2 plugin node editor with MIDI/audio port validation and native plugin GUI editing |
| `/soundboard` | Soundboard | Local audio clip triggers with per-sound volume, output device routing, and global native hotkeys |
| `/search` | Search | Browse, inspect, and favorite graphs shared on the backend |
| `/settings/*` | Settings | Audio device selection, audio engine executable/config management, live stdout/stderr log viewer, and service endpoints |
| `/account` | Account | Decoded JWT profile details, token expiry countdown, and logout |

## Environment Variables

Optional build-time defaults (overridable at runtime in Settings):

- `VITE_ENABLE_CLOUD_ACCOUNTS` (default: `false` in production builds; set to `true` automatically by `bazel run //:dev`) - enable login, account, discover, and cloud backend settings UI
- `VITE_DUCKS_URL` (default: `127.0.0.1:50051`) - audio engine gRPC endpoint
- `VITE_AUTH_URL` (default: `http://127.0.0.1:8081`) - backend auth HTTP gateway URL
- `VITE_GRAPH_URL` (default: `http://127.0.0.1:8081`) - backend graph HTTP gateway URL

## Build, Test & Dev Commands

From the repository root (on Windows with WSL installed, set `BAZEL_SH="C:\Program Files\Git\bin\bash.exe"` so Bazel uses Git Bash):

```powershell
# Build the native N-API global hotkey addon
bazel build //third_party/javascript/uiohook:uiohook_js

# Build the Vite renderer bundle
bazel build //ui:build

# Package the Windows Electron installer (bazel-bin/ui/dist/Ducks Setup 0.1.0.exe)
bazel build //ui:package

# Run ESLint, strict TypeScript typecheck, and Vitest unit tests
bazel test --test_output=errors //ui:lint //ui:typecheck //ui:test

# Interactive development
bazel run //ui:web_dev       # Vite dev server only
bazel run //ui:electron_dev  # Vite + Electron desktop window
```
