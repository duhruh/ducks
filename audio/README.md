# Ducks Audio Subsystem

The `audio/` directory is split into three clearly separated packages:

| Path | Role | Documentation |
| --- | --- | --- |
| `audio/engine/` | **Standalone C++20 audio engine library** — zero dependency on gRPC, Protobuf, TOML config, or Ducks' server daemon. Includes `AudioGraph`, 7 built-in DSP nodes, VST3 host/scanner/state codec, PortAudio/ASIO/WinMM MIDI, WASAPI per-app capture & routing, virtual driver bridge, soundboard decoding, and PocketFFT analysis. | [audio/engine/README.md](engine/README.md) |
| `audio/server/` | **Ducks audio daemon (`ducks-engine.exe`)** — imports `//audio/engine/...` and wraps it with `audio.proto` gRPC RPCs, `ducks.toml` configuration, `PluginRegistry`, `PluginWindow`, `GraphBuilder`, `MixerEngine`, and `main.cc`. | [audio/server/README.md](server/README.md) |
| `audio/proto/v1/audio/` | gRPC / Protocol Buffers API contract (`audio.proto`). | [audio.proto](proto/v1/audio/audio.proto) |

## Quick Commands

```powershell
# Build the standalone audio engine library
bazel build //audio/engine:engine

# Build the Ducks audio server daemon executable
bazel build //audio/server:main

# Build without ASIO (WASAPI / DirectSound / MME only)
bazel build --//audio:enable_asio=false //audio/server:main

# Run all audio library + server tests
bazel test --test_output=errors //audio/...

# Run the daemon with your config
.\bazel-bin\audio\server\main.exe --config audio\ducks.toml
```
