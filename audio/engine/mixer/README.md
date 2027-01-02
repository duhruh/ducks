# Ducks Mixer I/O & Routing Primitives (`//audio/engine/mixer`)

First-party C++20 hardware I/O, Windows audio routing, virtual driver IPC, and soundboard playback primitives. Used by `//audio/server:mixer_engine` and usable standalone with zero dependencies on gRPC or Protobuf.

## Targets & Files

| Target | Files | Responsibility |
| --- | --- | --- |
| `//audio/engine/mixer:stereo_ring_buffer` | `stereo_ring_buffer.h` | Lock-free single-producer single-consumer stereo float32 ring buffer. |
| `//audio/engine/mixer:device_endpoint` | `device_endpoint.{h,cc}` | `DeviceInputEndpoint` and `DeviceOutputEndpoint` for dedicated PortAudio streams, plus `SharedAsioDuplexEndpoint` — a single shared full-duplex PortAudio ASIO master stream that fans hardware inputs out to mixer input strips and sums output buses back using a synchronous `RenderClockCallback`, avoiding multi-handle ASIO conflicts and clock drift. |
| `//audio/engine/mixer:wasapi_app_capture` | `wasapi_app_capture.{h,cc}` | `listRunningAudioApps()` and `WasapiAppCapture` — per-process Windows WASAPI process loopback capture (Windows 10 build 20348+ / Windows 11). |
| `//audio/engine/mixer:app_audio_router` | `app_audio_router.{h,cc}` | `routeAppToDevice()`, `getAppPersistedOutputDevice()`, `getSystemDefaultAudioDevices()`, and `setSystemDefaultAudioDevice()` — per-app routing via `Windows.Media.Internal.AudioPolicyConfig` and system default role switching via `IPolicyConfig::SetDefaultEndpoint`. |
| `//audio/engine/mixer:virtual_driver_bridge` | `virtual_driver_bridge.{h,cc}` | `VirtualDriverBridge` — user-mode half of the lock-free 40-byte header + 8192-frame 48 kHz stereo float32 shared-memory ring (`Global\DucksVac_*`), binary-compatible with [`driver/ducks_vac/shared_ring.h`](../../../driver/ducks_vac/shared_ring.h). See [driver/ducks_vac/README.md](../../../driver/ducks_vac/README.md). |
| `//audio/engine/mixer:soundboard_player` | `soundboard_player.{h,cc}` | `SoundboardPlayer` — thread-safe multi-voice audio file player with decoded buffer caching (keyed by file path and target sample rate) and linear resampling. Supports WAV, MP3, FLAC, and OGG Vorbis via `dr_libs`, `stb_vorbis`, and Windows Media Foundation. |

## Third-Party Dependencies

- **PortAudio** (`@portaudio`, MIT) — device streams and optional ASIO backend (`//audio/engine:portaudio_runtime`).
- **dr_libs** (`@dr_libs`, MIT-0 / Public Domain) — WAV, MP3, and FLAC decoding.
- **stb_vorbis** (`@stb`, MIT / Public Domain) — Ogg Vorbis decoding.
- **spdlog** (`@spdlog`, MIT) — structured logging.

## Building

```powershell
# Build all mixer primitives
bazel build //audio/engine/mixer/...

# Build without ASIO (WASAPI / DirectSound / MME only)
bazel build --//audio:enable_asio=false //audio/engine/mixer/...
```
