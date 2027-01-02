# Ducks Audio Server (`//audio/server`)

The standalone Ducks audio daemon executable (`ducks-engine.exe`). It imports the isolated C++20 **`//audio/engine/...`** library and binds it to the Ducks application layer:

- `audio.proto` gRPC service (`//audio/proto/v1/audio`)
- TOML configuration (`ducks.toml` via `toml11`)
- Protobuf graph construction, studio mixer orchestration, plugin registry, and Win32 VST3 editor windows

---

## File Layout

| Path | Responsibility |
| --- | --- |
| `main.cc` | CLI entry point (`--config`, `--extra-plugin-dir`, `--probe-plugin`), signal handling, and ordered shutdown |
| `config.{h,cc}` | `toml11` configuration loader (`ducks.toml`) with legacy key compatibility |
| `grpc_server.{h,cc}` | `Audio::Service` RPC implementation and `GrpcServerRunner` lifecycle |
| `grpc_spectrum_analyser_streamer.{h,cc}` | `ducks::AudioStreamer` adapter streaming FFT frames over gRPC |
| `engine.{h,cc}` | Central Ducks runtime coordinator (`NativeEngine`) managing devices, graphs, mixer, MIDI, and editor windows |
| `graph_builder.{h,cc}` | Translates `AudioProcessorGraph` protobuf messages into live `AudioGraph` instances and wrapper graphs |
| `mixer_engine.{h,cc}` | Multi-channel Studio Mixer engine binding `MixerState`/`MixerMetersResponse` protos to `//audio/engine/mixer` |
| `plugin_registry.{h,cc}` | Unified catalog combining the 7 built-in DSP nodes and scanned VST3 plugins with proto metadata |
| `plugin_window.{h,cc}` | Native Win32 `HWND` hosting VST3 `IPlugView` editors and pushing state updates over gRPC |

---

## CLI Options

| Flag | Description |
| --- | --- |
| `--config=<path>` | Path to `ducks.toml` (uses built-in defaults if omitted) |
| `--extra-plugin-dir=<path>` | Additional VST3 scan directory (repeatable; used for the in-app Plugin Store) |
| `--probe-plugin=<path>` | Out-of-process single `.vst3` validation mode (exits `0` on success, `1` on failure) |

---

## Building, Running & Testing

```powershell
# Build the audio daemon executable
bazel build //audio/server:main

# Build without ASIO (WASAPI / DirectSound / MME only)
bazel build --//audio:enable_asio=false //audio/server:main

# Run all server & integration unit tests
bazel test --test_output=errors //audio/server/...

# Run directly with a config file
.\bazel-bin\audio\server\main.exe --config audio\ducks.toml
```

### Tests

| Target | Coverage |
| --- | --- |
| `//audio/server:config_test` | TOML config defaults, legacy keys, deduplication, and invalid file handling |
| `//audio/server:audio_graph_test` | `GraphBuilder` + `AudioGraph` DAG routing, cycles, PDC alignment, and lock-free plan swap |
| `//audio/server:mixer_engine_test` | Lock-free mixer topology updates, routing, metering, soundboard, and virtual driver bridge |
| `//audio/server:engine_test` | End-to-end `NativeEngine` wrapper graph, live mixer edits, parameter persistence, and mic check |
| `//audio/server:vst3_host_test` | Loads and processes audio through the in-repo compiled `//audio/engine/vst3:test_gain_vst3` plugin |
