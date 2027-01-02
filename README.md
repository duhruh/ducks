# Ducks

Ducks is a modern desktop audio plugin host, visual DSP graph editor, and online chain-sharing platform. It lets you wire VST3 plugins together in a node graph, monitor live spectrum output, trigger sounds via a soundboard with native global keybindings, and share graphs with friends.

Everything in this repository (C++ audio engine, Go backend, Protocol Buffers, N-API native keyboard hook, Electron + React UI, and Windows installer packaging) builds and tests with **Bazel 8 (Bzlmod)**.

## Screenshots

| Audio Decks & LED Spectrum Analyzer | Graph Editor & Plugin Rack |
| --- | --- |
| ![Audio Decks and LED Spectrum Analyzer](docs/assets/dashboard.png) | ![Graph Editor and Plugin Rack](docs/assets/graph-editor.png) |

| Soundboard Deck | Discover Chains |
| --- | --- |
| ![Soundboard Deck](docs/assets/soundboard.png) | ![Discover Chains](docs/assets/search.png) |

| Engine & Logs Settings | Account (Cloud Profile & Sync) |
| --- | --- |
| ![Engine and Logs Settings](docs/assets/settings.png) | ![Account Cloud Profile and Sync](docs/assets/account.png) |

| Sign In / Local Mode |
| --- |
| ![Sign In Screen](docs/assets/login.png) |

## Architecture

```mermaid
flowchart LR
    subgraph Desktop["Desktop Client (ui/)"]
        React["React 18 + TypeScript + Vite 6\nMUI 6 + RTK 2 + @xyflow/react 12"]
        Electron["Electron 35 Main Process\ncontextIsolation + preload.js"]
        Hotkeys["N-API hotkeys.node\n(Win32 WH_KEYBOARD_LL)"]
        React <-->|"window.ducksApi (IPC)"| Electron
        Electron <--> Hotkeys
    end

    subgraph Audio["Audio Engine (audio/)"]
        CppEngine["C++20 Native Ducks Engine\nPortAudio + VST3 + ASIO"]
        Plugins["Local Audio Plugins\n(.vst3)"]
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
| `audio/` | Isolated C++20 audio engine library (`audio/engine/`), Ducks gRPC daemon (`audio/server/`), and `audio.proto` contract |
| `backend/` | Go 1.26 sharing and auth backend (gRPC + grpc-gateway REST + PostgreSQL) and unit tests |
| `ui/` | Electron 35 + Vite 6 + React 18 + TypeScript 5 desktop app, Redux Toolkit 2 store, and Vitest test suite |
| `ui/native/hotkeys/` | First-party Bazel-compiled ABI-stable Win32 N-API addon for global hotkeys |
| `bazel/` | Bzlmod module extensions (`extensions.bzl`) and custom Bazel rules/macros (`rules.bzl`, `terraform.bzl`, `vm_test.bzl`) |
| `driver/ducks_vac/` | First-party WDM / PortCls WaveRT kernel-mode virtual audio driver (`ducks_vac.sys`) |
| `tools/` | Bazel-managed developer, release, CI, and installer tooling (`bump_version`, `js_launcher`, `go_driver`, `ducks_vac_installer`, `r2_cache_proxy`) |
| `infra/` | Terraform cloud infrastructure, validation, and CI plan/apply config |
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

### Local Build Cache

`.bazelrc` enables a shared local Bazel disk cache at `~/.cache/bazel-dc` (which expands to `%USERPROFILE%\.cache\bazel-dc` on Windows) with automatic garbage collection capped at 50 GB / 30 days. This speeds up builds and tests across branches and Git worktrees.

- Override the path or disable it (`common --disk_cache=`) in `user.bazelrc` or `~/.bazelrc`.
- **Windows tip:** Excluding `%USERPROFILE%\_bazel_%USERNAME%` and `%USERPROFILE%\.cache\bazel-dc` from Windows Defender real-time scanning can further improve C++ build speeds.

## Quickstart

### Build Everything

```powershell
bazel build //backend/cmd:main //audio/server:main //ui/native/hotkeys:hotkeys_js //ui:build //ui:package
```

Outputs:
- Backend binary: `bazel-bin/backend/cmd/main_/main.exe`
- Audio engine binary: `bazel-bin/audio/server/main.exe`
- Native hotkey addon: `bazel-bin/ui/native/hotkeys/hotkeys.node`
- Web bundle: `bazel-bin/ui/build/`
- Packaged Windows installer: `bazel-bin/ui/dist/Ducks Setup 0.1.0.exe`

### Run All Tests

```powershell
bazel test --test_output=errors //backend/... //audio/... //ui/...
```

This runs:
- Go backend tests (`//backend/pkg/...`: 8 test suites)
- C++ audio library & server GoogleTests (`//audio/engine/...`, `//audio/server/...`)
- UI checks (`//ui:lint`, `//ui:typecheck`, `//ui:test`)

### Local Development

- **Full stack (recommended)**: builds the C++20 Native Ducks Engine and launches the Go backend with persistent local SQLite (`.ducks-dev.db`, seeded with `dev@ducks.audio` / `ducks123` and 3 starter chains), Vite HMR, and Electron in one supervised command with clean Ctrl-C shutdown. The built audio engine binary and config paths are pre-filled in **Settings -> Developer** so you can override paths or inspect logs inside the app:
  ```powershell
  bazel run //:dev
  ```
  If `audio/ducks.toml` exists in the workspace, `//:dev` uses it automatically; otherwise it falls back to `audio/ducks.example.toml`.
- **Audio engine only**: copy `audio/ducks.example.toml` to `audio/ducks.toml`, edit plugin paths, and run:
  ```powershell
  .\bazel-bin\audio\server\main.exe --config audio\ducks.toml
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

- **VST3 (`.vst3`)**: Enabled natively using the MIT-licensed Steinberg VST3 SDK (`@vst3_public_sdk`, `@vst3_pluginterfaces`, `@vst3_base`).
- **ASIO**: Enabled on Windows via PortAudio using the Steinberg ASIO SDK (`--//audio:enable_asio=true` by default; pass `--//audio:enable_asio=false` to build with WASAPI/DirectSound/MME only).

## Native Global Keybindings (N-API)

Ducks compiles a lightweight first-party Win32 (`WH_KEYBOARD_LL`) and `node-addon-api` wrapper directly in Bazel (`//ui/native/hotkeys:hotkeys_js`). The resulting `hotkeys.node` addon uses ABI-stable Node-API (N-API) with a custom Windows delay-load hook that works inside both `node.exe` and `electron.exe`.

## Releases & CI

GitHub Actions is configured in [.github/workflows/release.yml](.github/workflows/release.yml). It runs **only** when:
- A version tag matching `v*` is pushed (for example, `v0.2.0`), or
- A maintainer triggers it manually via `workflow_dispatch`.

Each job runs tests, builds artifacts on `windows-latest`, and uploads the `backend`, `audio`, and `ui` outputs.

## Subsystem Documentation

- [audio/README.md](audio/README.md) - Audio subsystem overview
- [audio/engine/README.md](audio/engine/README.md) - Standalone C++20 audio engine library (zero gRPC/proto deps)
  - [audio/engine/builtin/README.md](audio/engine/builtin/README.md) - 7 built-in studio DSP nodes (`Ducks Denoise`, `Gate`, `EQ`, `Comp`, `De-Esser`, `Limiter`, `Utility`)
  - [audio/engine/vst3/README.md](audio/engine/vst3/README.md) - VST3 scanner, host, `DKV3` state codec, and test plugin
  - [audio/engine/mixer/README.md](audio/engine/mixer/README.md) - PortAudio/ASIO endpoints, WASAPI per-app capture & routing, virtual driver bridge, and soundboard player
- [audio/server/README.md](audio/server/README.md) - Ducks gRPC audio daemon & CLI entry point
- [backend/README.md](backend/README.md) - Go sharing backend, REST/gRPC API, JWT/RBAC auth, and Docker setup
- [ui/README.md](ui/README.md) - Electron desktop app, Vite/React/RTK architecture, soundboard, and keybindings
- [ui/native/hotkeys/README.md](ui/native/hotkeys/README.md) - First-party Win32 N-API global hotkeys addon (`hotkeys.node`)
- [driver/ducks_vac/README.md](driver/ducks_vac/README.md) - First-party WDM / PortCls WaveRT virtual audio driver (`ducks_vac.sys`)
- [tools/README.md](tools/README.md) - Bazel-managed repository tooling (`bump_version`, `version_sync_test`, `js_launcher`, `go_driver`)
  - [tools/ducks_vac_installer/README.md](tools/ducks_vac_installer/README.md) - Native Win32 SetupAPI virtual audio driver installer
  - [tools/r2_cache_proxy/README.md](tools/r2_cache_proxy/README.md) - Cloudflare R2 Bazel remote cache SigV4 proxy
- [bazel/README.md](bazel/README.md) - Custom Bazel rules, macros, and Bzlmod extensions
- [infra/README.md](infra/README.md) - Terraform cloud infrastructure configuration

## License

Ducks is **source-available for personal, non-commercial use only**. You are welcome to read the code, learn from it, compile it yourself, and modify it locally for personal use, but **you may not redistribute, sell, or commercially use** the software or any modified versions. See [LICENSE](LICENSE) for full terms.
