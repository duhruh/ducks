# Ducks

Ducks is a modern desktop audio plugin host, visual DSP graph editor, and online chain-sharing platform. It lets you wire VST3 and legacy VST2 plugins together in a node graph, monitor live spectrum output, trigger sounds via a soundboard with native global keybindings, and share graphs with friends.

Everything in this repository (C++ audio engine, Go backend, Protocol Buffers, N-API native keyboard hook, Electron + React UI, and Windows installer packaging) builds and tests with **Bazel 8 (Bzlmod)**.

## Screenshots

| Audio Decks & LED Spectrum Analyzer | Graph Editor & Plugin Rack |
| --- | --- |
| ![Audio Decks and LED Spectrum Analyzer](docs/assets/dashboard.png) | ![Graph Editor and Plugin Rack](docs/assets/graph-editor.png) |

| Soundboard Deck | Discover Chains |
| --- | --- |
| ![Soundboard Deck](docs/assets/soundboard.png) | ![Discover Chains](docs/assets/search.png) |

| Engine & Logs Settings | Account (Demo Mode) |
| --- | --- |
| ![Engine and Logs Settings](docs/assets/settings.png) | ![Account Demo Mode](docs/assets/account.png) |

| Sign In / Explore Demo / Local Mode |
| --- |
| ![Sign In Screen](docs/assets/login.png) |

## Architecture

```mermaid
flowchart LR
    subgraph Desktop["Desktop Client (ui/)"]
        React["React 18 + TypeScript + Vite 6\nMUI 6 + RTK 2 + @xyflow/react 12"]
        Electron["Electron 35 Main Process\ncontextIsolation + preload.js"]
        Uiohook["N-API uiohook.node\n(libuiohook 1.2.2)"]
        React <-->|"window.ducksApi (IPC)"| Electron
        Electron <--> Uiohook
    end

    subgraph Audio["Audio Engine (audio/)"]
        CppEngine["C++20 / JUCE 8.0.18-security\nVST3 + VST2 + ASIO 2.3.3"]
        Plugins["Local Audio Plugins\n(.vst3 / .dll)"]
        CppEngine --> Plugins
    end

    subgraph Cloud["Sharing Backend (backend/)"]
        Gateway["grpc-gateway HTTP REST\n(:8081)"]
        GrpcSrv["Go 1.26 gRPC Server\n(:8080, JWT + RBAC)"]
        DB["PostgreSQL\n(GORM + pgx/v5)"]
        Gateway --> GrpcSrv
        GrpcSrv --> DB
    end

    Electron <-->|"gRPC (:50051)\naudio.proto"| CppEngine
    React <-->|"HTTP REST (Bearer JWT)\n/v1/auth, /v1/graph*"| Gateway
```

## Repository Structure

| Path | Description |
| --- | --- |
| `audio/` | C++ JUCE 8 audio engine, gRPC server (`audio.proto`), plugin host, FFT spectrum analyser, and GoogleTest unit tests |
| `backend/` | Go 1.26 sharing and auth backend (gRPC + grpc-gateway REST + PostgreSQL) and unit tests |
| `ui/` | Electron 35 + Vite 6 + React 18 + TypeScript 5 desktop app, Redux Toolkit 2 store, and Vitest test suite |
| `third_party/javascript/uiohook/` | Bazel-compiled ABI-stable N-API addon wrapping `libuiohook` 1.2.2 for global hotkeys |
| `third_party/cpp/com/github/steinbergmedia/vst3sdk/` | Vendored legacy VST2 headers (`aeffect.h`, `aeffectx.h`, `vstfxstore.h`) for `JUCE_PLUGINHOST_VST=1` |
| `bazel/` | Bzlmod module extensions (`extensions.bzl`) and custom native addon rules (`rules.bzl`) |
| `.github/workflows/release.yml` | Release CI workflow (builds and tests all 3 subsystems on Windows) |

## Prerequisites

- **Bazelisk** (reads `.bazelversion`, pinned to Bazel `8.9.0`)
- **Windows C++ toolchain**: Visual Studio 2022 or Visual Studio 2026 with the **Desktop development with C++** workload and Windows 10/11 SDK
- **Git for Windows** (provides `bash.exe` for `aspect_rules_js` scripts)
- **Go 1.26+** (optional on host; Bazel fetches the Go toolchain automatically, host Go is handy for `go mod tidy`)
- **Node.js & pnpm 9+** (optional on host; Bazel fetches Node automatically, host `pnpm` is handy when updating `pnpm-lock.yaml`)

### Windows Environment Variables

If Bazel does not auto-detect your Visual Studio installation (for example, Visual Studio Community 2026 under `18\Community`) or picks up WSL's `bash.exe` instead of Git Bash, set these in PowerShell before running Bazel (or put equivalent `--action_env` entries in a gitignored `user.bazelrc`):

```powershell
$env:BAZEL_SH = "C:\Program Files\Git\bin\bash.exe"
$env:BAZEL_VS = "C:\Program Files\Microsoft Visual Studio\18\Community"
$env:BAZEL_VC = "C:\Program Files\Microsoft Visual Studio\18\Community\VC"
```

## Quickstart

### Build Everything

```powershell
bazel build //backend/cmd:main //audio/ducks:main //third_party/javascript/uiohook:uiohook_js //ui:build //ui:package
```

Outputs:
- Backend binary: `bazel-bin/backend/cmd/main_/main.exe`
- Audio engine binary: `bazel-bin/audio/ducks/main.exe`
- Native hotkey addon: `bazel-bin/third_party/javascript/uiohook/uiohook.node`
- Web bundle: `bazel-bin/ui/build/`
- Packaged Windows installer: `bazel-bin/ui/dist/Ducks Setup 0.1.0.exe`

### Run All Tests

```powershell
bazel test --test_output=errors //backend/... //audio/... //ui/...
```

This runs:
- Go backend tests (`//backend/pkg/...`: 8 test suites)
- C++ audio engine GoogleTests (`//audio/ducks:...`: 4 test suites)
- UI checks (`//ui:lint`, `//ui:typecheck`, `//ui:test`)

### Local Development

- **Full stack (recommended)**: builds the C++ JUCE audio engine and launches the Go backend with persistent local SQLite (`.ducks-dev.db`, seeded with `dev@ducks.audio` / `ducks123` and 3 starter chains), Vite HMR, and Electron in one supervised command with clean Ctrl-C shutdown. The built audio engine binary and config paths are pre-filled in **Settings -> Engine & Logs** so you can Start, Stop, Restart, and view live engine logs inside the app:
  ```powershell
  bazel run //:dev
  ```
  If `audio/ducks.toml` exists in the workspace, `//:dev` uses it automatically; otherwise it falls back to `audio/ducks.example.toml`.
- **Audio engine only**: copy `audio/ducks.example.toml` to `audio/ducks.toml`, edit plugin paths, and run:
  ```powershell
  .\bazel-bin\audio\ducks\main.exe --config audio\ducks.toml
  ```
- **Backend only**: use `backend/ducks.dev.toml` for local SQLite (`-seed` creates the dev account and starter chains) or start PostgreSQL (see [backend/README.md](backend/README.md)):
  ```powershell
  .\bazel-bin\backend\cmd\main_\main.exe -config backend\ducks.dev.toml -seed
  ```
- **UI dev server only**:
  ```powershell
  bazel run //ui:web_dev       # Browser only (Vite on http://localhost:5173)
  bazel run //ui:electron_dev  # Full Electron desktop app with Vite HMR
  ```

## Audio Plugin Formats & ASIO

- **VST3 (`.vst3`)**: Enabled natively via JUCE 8 (`JUCE_PLUGINHOST_VST3=1`) with no external SDK required.
- **VST2 (`.dll`)**: Enabled via `JUCE_PLUGINHOST_VST=1` using the vendored legacy Steinberg VST2 headers in `third_party/cpp/com/github/steinbergmedia/vst3sdk/pluginterfaces/vst2.x/` (for plugins such as ReaPlugs).
- **ASIO**: Enabled on Windows via `JUCE_ASIO=1` and `JUCE_ASIO_USE_EXTERNAL_SDK=1` using Steinberg ASIO SDK `2.3.3` fetched by `bazel/extensions.bzl`.

## Native Global Keybindings (N-API)

Instead of relying on abandoned `node-gyp` or NAN builds tied to a single Electron V8 ABI, Ducks compiles `libuiohook` 1.2.2 and a small `node-addon-api` wrapper directly in Bazel (`//third_party/javascript/uiohook:uiohook_js`). The resulting `uiohook.node` addon uses ABI-stable Node-API (N-API) with a custom Windows delay-load hook that works inside both `node.exe` and `electron.exe`.

## Releases & CI

GitHub Actions is configured in [.github/workflows/release.yml](.github/workflows/release.yml). It runs **only** when:
- A version tag matching `v*` is pushed (for example, `v0.2.0`), or
- A maintainer triggers it manually via `workflow_dispatch`.

Each job runs tests, builds artifacts on `windows-latest`, and uploads the `backend`, `audio`, and `ui` outputs.

## Subsystem Documentation

- [audio/README.md](audio/README.md) - C++ JUCE 8 audio engine, plugin scanning, gRPC API, and config reference
- [backend/README.md](backend/README.md) - Go sharing backend, REST/gRPC API, JWT/RBAC auth, and Docker setup
- [ui/README.md](ui/README.md) - Electron desktop app, Vite/React/RTK architecture, soundboard, and keybindings
