# Ducks Audio Engine (`//audio/engine`)

Standalone, reusable C++20 real-time audio engine library. Designed with **zero dependencies on gRPC, Protobuf, TOML config, or the Ducks daemon (`//audio/server`)**, so it can be embedded, tested, and reasoned about independently.

---

## Module Layout

| Package | Targets | Responsibility |
| --- | --- | --- |
| `//audio/engine` | `core_headers`, `spsc_ring_buffer`, `portaudio_runtime`, `message_loop`, `audio_streamer`, `audio_streamable`, `gain_processor`, `spectrum_analyser_slicer`, `spectrum_analyser_processor`, `mic_check`, `audio_graph`, `device_controller`, `engine` (umbrella) | Core `AudioProcessor` interface, lock-free DAG `AudioGraph` with PDC, PortAudio/ASIO/WinMM MIDI device controller, Win32 STA message loop, PocketFFT spectrum analyzer, Mic Check processor, and wait-free SPSC queues |
| `//audio/engine/builtin` | `builtin`, `builtin_dsp_test` | 7 first-party studio DSP nodes (`Ducks Denoise` with RNNoise + spectral subtraction, `Gate`, `EQ`, `Comp`, `De-Esser`, `Limiter`, `Utility`) — [builtin/README.md](builtin/README.md) |
| `//audio/engine/vst3` | `vst3_state`, `vst3_scanner`, `vst3_host`, `vst3_state_test`, `test_gain_vst3` | MIT Steinberg VST3 SDK bundle scanner, `IComponent`/`IEditController` host, and dual-stream Base64 state codec (`DKV3` + legacy fallback formats) — [vst3/README.md](vst3/README.md) |
| `//audio/engine/mixer` | `stereo_ring_buffer`, `app_audio_router`, `wasapi_app_capture`, `virtual_driver_bridge`, `device_endpoint`, `soundboard_player` | Shared full-duplex ASIO/PortAudio device endpoints, WASAPI per-app process loopback capture, Windows default endpoint routing, `ducks_vac` shared-memory ring bridge, and multi-format soundboard audio decoding (`dr_libs`, `stb_vorbis`, Windows Media Foundation) — [mixer/README.md](mixer/README.md) |

---

## Architectural Guarantees

- **Strict Layering**: `//audio/engine/...` never depends on `//audio/proto/...`, `//audio/server/...`, `@com_github_grpc_grpc`, or `@toml11`.
  Verify anytime with:
  ```powershell
  bazel query 'deps(//audio/engine/...) intersect (//audio/proto/... + //audio/server/... + @com_github_grpc_grpc//... + @toml11//...)'
  ```
- **Real-Time Safety**: `AudioGraph` compiles immutable `RenderPlan` snapshots (topological sort, scratch buffers, PDC delay lines) off the audio thread and swaps them atomically.
- **Generic Streaming Interface**: `ducks::AudioStreamer` and `ducks::AudioStreamable` decouple FFT frame emission from any specific transport (gRPC, WebSocket, tests).
- **Dedicated STA Thread**: `MessageLoop` isolates COM/ASIO initialization and Win32 window pumping from background audio/IPC threads.

---

## Third-Party Dependencies

| Dependency | License | Role |
| --- | --- | --- |
| **PortAudio** | MIT | Cross-platform audio I/O (WASAPI, ASIO, DirectSound, MME) |
| **Steinberg VST3 SDK** | MIT | VST3 plugin scanning and hosting |
| **Steinberg ASIO SDK 2.3.5** | Steinberg ASIO License | Optional low-latency ASIO driver support (`--//audio:enable_asio`) |
| **PocketFFT** | BSD-3-Clause | Real-time FFT for spectrum analysis and spectral denoising |
| **RNNoise** | BSD-3-Clause | Neural voice noise suppression |
| **dr_libs** | MIT-0 / Public Domain | WAV, MP3, and FLAC decoding |
| **stb_vorbis** | MIT / Public Domain | Ogg Vorbis decoding |
| **spdlog** | MIT | Structured logging |

> ASIO and VST are registered trademarks of Steinberg Media Technologies GmbH.

---

## Building & Testing

```powershell
# Build the umbrella library (all modules)
bazel build //audio/engine:engine

# Build without ASIO (WASAPI / DirectSound / MME only)
bazel build --//audio:enable_asio=false //audio/engine:engine

# Run standalone audio engine library tests
bazel test --test_output=errors //audio/engine/...
```
