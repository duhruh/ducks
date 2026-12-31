# Ducks Native Audio Engine (`//audio/native`)

A 100% JUCE-free, C++20 real-time audio engine implementing the full Ducks gRPC audio service (`audio.proto.v1.audio.Audio`). Designed as a drop-in replacement for the legacy JUCE engine (`//audio/ducks`), it runs side-by-side in development (`bazel run //:dev`) and can be selected for packaging via `--//audio:engine=native`.

---

## Architecture Overview

```mermaid
flowchart LR
    UI["Electron / React UI"] -->|gRPC| Server["grpc_server"]
    Server --> Engine["NativeEngine"]
    Engine --> Loop["Win32 STA MessageLoop"]
    Engine --> DevCtrl["AudioDeviceController (PortAudio + WinMM MIDI)"]
    Engine --> Mixer["MixerEngine (Shared Full-Duplex ASIO / WASAPI / Virtual Driver)"]
    Engine --> Graph["AudioGraph (Lock-Free RenderPlan + PDC)"]
    Engine --> Reg["PluginRegistry"]
    Reg --> Builtin["7 Built-in DSP Nodes"]
    Reg --> VST3["VST3 Host & Native Editor Windows"]
    Graph --> Slicer["SpectrumAnalyserSlicer (PocketFFT)"]
    Mixer --> Slicer
    Slicer -->|gRPC stream| UI
```

### Directory Layout

| Path | Responsibility |
| --- | --- |
| `processor.h`, `types.h`, `base64.h` | Core `AudioProcessor` interface, `AudioBuffer`, `MidiBuffer`, FNV-1a node IDs, Base64 utilities |
| `audio_graph.{h,cc}` | DAG audio/MIDI graph with Kahn topological sorting, automatic Plugin Delay Compensation (PDC), and lock-free `RenderPlan` swapping |
| `graph_builder.{h,cc}` | Translates `AudioProcessorGraph` protobufs into live `AudioGraph` instances and wrapper graphs (`Input -> MicCheck -> Custom Graph -> MasterGain -> SpectrumAnalyser -> Output`) |
| `engine.{h,cc}` | Central coordinator (`NativeEngine`) owning `graphMap_`, standalone `mainProcessor_`, `MixerEngine`, `AudioDeviceController`, `PluginRegistry`, and Win32 VST3 editor windows |
| `device_controller.{h,cc}` | Standalone PortAudio audio I/O (WASAPI, ASIO, DirectSound, MME), hot-refresh enumeration, dynamic sample rate & buffer size reconfiguration, and WinMM MIDI I/O |
| `portaudio_runtime.h` | Ref-counted `PortAudioLease` managing `Pa_Initialize` / `Pa_Terminate` and sole-holder re-initialization when external ASIO locks release |
| `message_loop.{h,cc}` | Dedicated Windows STA thread for COM/ASIO initialization, PortAudio stream control, and native Win32 VST3 editor message pumping |
| `spectrum_analyser_slicer.{h,cc}` | Persistent lock-free SPSC-buffered FFT analyzer (`pocketfft`) with token-scoped gRPC streamers shared across Patchbay and Studio Mixer |
| `spectrum_analyser_processor.{h,cc}` | Pass-through graph node feeding `SpectrumAnalyserSlicer` |
| `mic_check.{h,cc}` | Interactive microphone recording, playback, and loudness/clipping measurement processor |
| `gain_processor.{h,cc}` | Master output gain stage with smooth parameter updates |
| `spsc_ring_buffer.h` | Wait-free single-producer / single-consumer ring buffer for audio-thread to worker-thread handoff |
| `grpc_server.{h,cc}`, `main.cc` | gRPC server exposing all audio, graph, plugin, mixer, MIDI, mic-check, and spectrum-streaming RPCs |
| `builtin/` | Zero-dependency studio DSP suite (`Ducks Denoise`, `Ducks Gate`, `Ducks EQ`, `Ducks Comp`, `Ducks De-Esser`, `Ducks Limiter`, `Ducks Utility`) |
| `mixer/` | Multi-channel `MixerEngine`, `SharedAsioDuplexEndpoint` / PortAudio endpoints, and `SoundboardPlayer` (`dr_libs` + `stb_vorbis`) |
| `vst3/` | Steinberg VST3 SDK scanner, host (`Vst3Host`), dual-stream Base64 state serialization (`VST3:` prefix), and Win32 `IPlugView` plugin editor windows |

---

## Key Design Details

### 1. Real-Time Safety & Lock-Free Mixing
- **`AudioGraph` (`audio_graph.cc`):** Structural graph changes build a new immutable `RenderPlan` (topological order, pre-allocated channel buffers, PDC delay lines) off the audio thread and swap `activePlanPtr_` atomically. Retired plans are garbage-collected only after active audio callbacks finish.
- **`MixerEngine` (`mixer/mixer_engine.cc`):** Uses an immutable `MixerTopology` snapshot swapped under a brief spinlock. Real-time audio rendering, 60 fps meter polling (`getMeters()`), and fast-path parameter updates (`tryFastUpdate()` for faders, mute, solo, mono, FX bypass, and bus routing) execute without mutex contention or `MessageLoop` hops.
- **Smooth Faders:** Strip and bus gains ramp per-sample inside the audio callback to eliminate zipper noise and pops during rapid slider drags.

### 2. Shared Full-Duplex ASIO Master Clock
Many Windows ASIO drivers (such as `Yamaha Steinberg USB ASIO`) enforce a single-client exclusive lock per process.
- When Studio Mixer enables an ASIO input strip and/or ASIO output bus on the same driver, `SharedAsioDuplexEndpoint` (`mixer/device_endpoint.cc`) opens **one** full-duplex PortAudio ASIO stream and drives `MixerEngine` in **1:1 hardware callback lockstep**.
- `AudioDeviceController` automatically suspends its standalone stream while Studio Mixer owns ASIO and resumes cleanly (with retry backoff for USB driver release) when Studio Mixer is disabled.
- Sample rate and buffer size can be queried (`CurrentAudioDevice` reports the live Studio Mixer ASIO clock when active) and changed dynamically via `SetAudioDevice`.

### 3. Live Patchbay Editing & Spectrum Tap
- Incremental RPCs (`AddNode`, `DeleteNode`, `AddConnection`, `DeleteConnection`, `SetPluginParameter`) update `graphMap_`, standalone `mainProcessor_`, and any Studio Mixer strips running that graph immediately.
- `CreateGraph` and `AddConnection` deduplicate edges automatically, and `DeleteConnection` removes all matching edges to prevent ghost connections.
- `SpectrumAnalyserSlicer` persists across standalone and Studio Mixer transitions and supports selecting any Mixer strip (`strip:<id>`), bus (`bus:<id>`), or automatic tap via `SpectrumAnalyserRequest.sourceId`.

### 4. Built-in Studio DSP (`audio/native/builtin/`)
All built-in processors inherit from `BuiltinDspNode` (providing real-time input/output/gain-reduction metering and parameter persistence):

| Plugin Name | Description |
| --- | --- |
| **Ducks Denoise** | Dual-mode denoiser: RNNoise neural speech denoising (48 kHz internal frame resampling via `std::deque` FIFO) + low-latency spectral subtraction (`pocketfft`) + high-pass filter |
| **Ducks Gate** | Noise gate / downward expander with threshold, range, ratio, attack, hold, and release |
| **Ducks EQ** | 3-band parametric/shelving EQ + selectable high-pass filter using biquad sections |
| **Ducks Comp** | RMS/peak stereo compressor with threshold, ratio, attack, release, makeup gain, and wet/dry mix |
| **Ducks De-Esser** | Sidechain sibilance detector and dynamic attenuation |
| **Ducks Limiter** | Brickwall peak limiter with input drive, ceiling, and release |
| **Ducks Utility** | Gain, stereo pan, phase invert, and mono sum |

### 5. VST3 Hosting (`audio/native/vst3/`)
- Scans standard system VST3 directories and user-configured paths (`vst3_scanner.cc`).
- Hosts VST3 `IComponent` + `IEditController` plugins (`vst3_host.cc`) with parameter mapping, MIDI note/CC forwarding, and dual-stream Base64 state persistence (`vst3_state.cc`).
- Opens native Win32 editor windows (`plugin_window.cc`) on the STA `MessageLoop` thread via `IPlugView`, saving updated plugin state back to `graphMap_` when closed.

---

## Building, Running & Testing

### Bazel Build Flags
Defined in [`audio/BUILD`](../BUILD):

| Flag | Default | Values | Purpose |
| --- | --- | --- | --- |
| `--//audio:engine` | `juce` | `juce`, `native` | Selects which audio backend binary is packaged |
| `--//audio:enable_asio` | `true` | `true`, `false` | Enables or disables Steinberg ASIO support in PortAudio |

### Common Commands

```powershell
# Build the native audio engine binary
bazel build //audio/native:main

# Build without ASIO (WASAPI / DirectSound / MME only)
bazel build --//audio:enable_asio=false //audio/native:main

# Run the full dev stack (defaults to Native JUCE-Free engine; supports live switching in Settings)
$env:BAZEL_SH = "C:\Program Files\Git\bin\bash.exe"
bazel run //:dev

# Run all native engine unit tests + gRPC parity test against the legacy JUCE engine
bazel test --test_output=errors //audio/native/...
```

### Test Targets

| Target | Coverage |
| --- | --- |
| `//audio/native:audio_graph_test` | DAG routing, cycle rejection, PDC delay alignment, lock-free plan swap |
| `//audio/native:builtin/builtin_dsp_test` | All 7 built-in DSP nodes, metering, RNNoise resampling, parameter handling |
| `//audio/native:device_controller_test` | PortAudio enumeration, device switching, sample rate / buffer size setup, MIDI |
| `//audio/native:engine_test` | Wrapper graph, live Mixer connection edits, deduplication, parameter persistence, mic check |
| `//audio/native:mic_check_test` | Recording, playback, and loudness analysis state machine |
| `//audio/native:mixer/mixer_engine_test` | Lock-free topology updates, routing, metering, soundboard playback, virtual driver bridge |
| `//audio/native:spectrum_analyser_slicer_test` | FFT slicing, SPSC ring buffer, token-scoped multi-streamer lifecycle |
| `//audio/native/vst3:vst3_host_test` | End-to-end loading and audio processing of an in-repo compiled `.vst3` test plugin |
| `//audio/native/vst3:vst3_state_test` | Base64 component + controller state round-trip |
| `//audio/native:parity_test` | Spawns both `//audio/native:main` and `//audio/ducks:main` and verifies gRPC API parity |

---

## Third-Party Dependencies & Licensing

`//audio/native` has **zero JUCE dependencies**. All external libraries are permissively licensed (with optional Steinberg ASIO SDK support):

| Dependency | License | Role |
| --- | --- | --- |
| **PortAudio** | MIT | Cross-platform audio I/O (WASAPI, ASIO, DirectSound, MME) |
| **Steinberg VST3 SDK** | MIT | VST3 plugin scanning, hosting, and native editor views |
| **Steinberg ASIO SDK 2.3.5** | Steinberg ASIO License | Optional low-latency ASIO driver interface (`--//audio:enable_asio`) |
| **PocketFFT** | BSD-3-Clause | Real-time FFT for spectrum analyzer and spectral denoiser |
| **RNNoise** | BSD-3-Clause | Neural voice noise suppression |
| **dr_libs** (`dr_wav`, `dr_mp3`, `dr_flac`) | Public Domain / MIT-0 | Soundboard audio decoding |
| **stb_vorbis** | Public Domain / MIT | Ogg Vorbis soundboard decoding |
| **gRPC / Protobuf / spdlog** | Apache-2.0 / BSD-3 / MIT | RPC transport, schema serialization, structured logging |

> ASIO is a trademark and software of Steinberg Media Technologies GmbH.
