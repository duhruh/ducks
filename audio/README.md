# Ducks Audio Engine

The Ducks audio engine is a standalone C++20 real-time host (`//audio/native`) built on **PortAudio**, the **MIT-licensed Steinberg VST3 SDK**, **PocketFFT**, **RNNoise**, and **gRPC**. It manages audio/MIDI hardware, scans and hosts VST3 plugins alongside 7 built-in studio DSP nodes, drives the multi-channel Studio Mixer, computes live FFT spectrum data, and exposes everything over the local gRPC API defined in [proto/v1/audio/audio.proto](proto/v1/audio/audio.proto).

See [audio/native/README.md](native/README.md) for full architecture details, DSP node documentation, build flags, and test targets.

## Quick Commands

```powershell
# Build the audio engine executable
bazel build //audio/native:main

# Build without ASIO (WASAPI / DirectSound / MME only)
bazel build --//audio:enable_asio=false //audio/native:main

# Run all C++ GoogleTest suites
bazel test --test_output=errors //audio/...

# Run the engine with your config
.\bazel-bin\audio\native\main.exe --config audio\ducks.toml
```
