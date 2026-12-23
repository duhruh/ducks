# Ducks Audio Engine

The Ducks audio engine is a standalone C++20 host built on **JUCE 8.0.18-security** and **gRPC**. It manages audio/MIDI hardware, scans and instantiates VST3 and legacy VST2 plugins, executes nested `juce::AudioProcessorGraph` routing chains, computes live FFT spectrum data, and exposes everything over a local gRPC API defined in [proto/v1/audio/audio.proto](proto/v1/audio/audio.proto).

## Highlights

- **JUCE 8.0.18-security** modularized cleanly in Bazel (`third_party/cpp/com/github/juce-framework/JUCE/BUILD.external`)
- **VST3 + legacy VST2** hosting (`JUCE_PLUGINHOST_VST3=1`, `JUCE_PLUGINHOST_VST=1` via vendored `pluginterfaces/vst2.x` headers)
- **Windows ASIO 2.3.3** support (`JUCE_ASIO=1`, `JUCE_ASIO_USE_EXTERNAL_SDK=1`) alongside standard OS audio backends
- **Bundle-aware scanning** for both `.vst3` directory bundles and `.dll` VST2 files (case-insensitive extensions, validated via JUCE's `AudioPluginFormat::fileMightContainThisPluginType`)
- **Live FFT spectrum streaming** via a lock-free `juce::AbstractFifo` ring buffer and mutex-protected gRPC streamer
- **Safe plugin editor windows** managed on the JUCE message thread via a shared `EditSession` (prevents use-after-free when a gRPC stream closes before its window)

## Architecture

| Component | Responsibility |
| --- | --- |
| `ducks/main.cc` | Global-scope `START_JUCE_APPLICATION(ducks::DuckJuce)` entry point |
| `ducks/duck_juce.*` | App lifecycle, CLI `--config` parsing, look-and-feel setup, and ordered shutdown |
| `ducks/config.*` | `toml11` v4.4.0 configuration loader with non-throwing error reporting and legacy key compatibility |
| `ducks/grpc_thread.*` | Background thread hosting the gRPC server with clean `shutdownServer()` support |
| `ducks/ducks_server.*` | `Audio::Service` RPC handlers returning proper `grpc::Status` codes |
| `ducks/ducks.*` | Engine core: device management, plugin cache, graph lifecycle, wrapper graph (`custom -> MasterGain -> SpectrumAnalyser -> OutputAudio`), and MIDI routing |
| `ducks/gain_processor.*` | Internal master gain processor (`juce::ParameterID{"gain", 1}`) |
| `ducks/spectrum_analyser_*.*` | Audio processor + lock-free FIFO + `TimeSliceThread` FFT worker + gRPC streamer |
| `ducks/plugin_window.*` | Native plugin GUI wrapper with `EditSession` state sync back to the UI |

### Thread-Safety & Shutdown Model

- `Ducks` guards mutable state with a mutex and marshals JUCE UI, device manager, plugin format manager, and graph mutations onto the JUCE message thread via `runOnMessageThread(...)` (with inline execution support for headless unit tests).
- `SpectrumAnalyserSlicer` receives audio samples over a lock-free `juce::AbstractFifo` and runs FFT/streaming on a normal-priority `TimeSliceThread` with a mutex-guarded streamer.
- Shutdown runs strictly in order: `grpcThread.shutdownServer()`, `ducks->shutdown()` (closes windows, removes audio callback, clears graph processor, resets managers), and `juce::LookAndFeel::setDefaultLookAndFeel(nullptr)`.

## Configuration (`ducks.toml`)

See [ducks.example.toml](ducks.example.toml) for a ready-to-edit template:

```toml
[server]
host = "0.0.0.0:50051"

[plugin]
directories = [
  "C:\\Program Files\\Common Files\\VST3",
  "C:\\Program Files\\Steinberg\\VstPlugins\\ReaPlugs\\",
]
extensions = [".vst3", ".dll"]

[log]
level = "debug"
```

| Section / Key | Default | Description |
| --- | --- | --- |
| `server.host` | `127.0.0.1:50051` | Bind address for the gRPC server |
| `plugin.directories` | `[]` | List of folders to recursively scan for plugins (also accepts legacy `plugin.directory`) |
| `plugin.extensions` | `[".vst3", ".dll"]` | Extensions to match, case-insensitive (also accepts legacy `plugin.extension`) |
| `log.level` | `info` | `spdlog` level filter (`trace`, `debug`, `info`, `warn`, `error`) |

## gRPC API Overview (`audio.proto`)

Service: `audio.proto.v1.audio.Audio`

- **Audio devices**: `Start`, `ListAudioDevices`, `SetAudioDevice`, `CurrentAudioDevice`
- **Plugins**: `ListPlugins`, `DescribePlugin`, `SetPluginParameter`, `EditPlugin` (server-streaming editor state updates)
- **Graphs**: `CreateGraph`, `ListGraphs`, `EnableGraph`, `GetCurrentGraph`, `StopGraph`, `AddNode`, `DeleteNode`, `AddConnection`, `DeleteConnection`
- **Metering**: `SpectrumAnalyser` (server-streaming FFT bins)
- **MIDI**: `ListMidiDevices`, `AddMidiDevice`, `ToggleMidiDevice` (prefers device `identifier` with fallback to `name`)

## Build, Test & Run

From the repository root (on Windows, ensure `BAZEL_VS` and `BAZEL_VC` point to your Visual Studio install if needed):

```powershell
# Build the audio engine executable
bazel build //audio/ducks:main

# Run all C++ GoogleTest suites
bazel test --test_output=errors //audio/ducks/...

# Run the engine with your config
.\bazel-bin\audio\ducks\main.exe --config audio\ducks.toml
```

### Unit Tests

- `config_test`: defaults, legacy single-key compatibility, multi-directory/extension loading, deduplication, and missing/invalid file handling
- `spectrum_analyser_slicer_test`: FIFO thresholds, FFT output streaming, and concurrent add/remove/process safety
- `ducks_graph_test`: wrapper graph construction (including `Analyser`), `stringToNodeID`, missing-item delete safety, null-safety guards, and live `EnableGraph`/`StopGraph` wiring
