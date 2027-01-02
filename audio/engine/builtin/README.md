# Ducks Built-in Studio DSP (`//audio/engine/builtin`)

First-party C++20 studio DSP library implementing `ducks::AudioProcessor` via `BuiltinDspNode`, with zero dependencies on gRPC, Protobuf, TOML configuration, or the UI.

## Included Processors

Registered in [`builtin_registry.h`](builtin_registry.h) / [`builtin_registry.cc`](builtin_registry.cc) via `listBuiltinDescriptions()`, `findBuiltinDescription()`, and `createBuiltinInstance()`:

| Name | Source | Description & Key Parameters |
| --- | --- | --- |
| **Ducks Denoise** | `denoise_processor.{h,cc}` | Dual-mode noise suppression: AI Voice mode using RNNoise (`@rnnoise`, 480-sample frames) and Studio spectral subtraction using PocketFFT (`@pocketfft`, 512-pt FFT / 256-sample hop). Controls: mode, strength, pre-high-pass frequency, bypass. |
| **Ducks Gate** | `gate_processor.{h,cc}` | Envelope noise gate with hold timer. Controls: threshold, range, ratio, attack (ms), hold (ms), release (ms), bypass. |
| **Ducks EQ** | `eq_processor.{h,cc}` | 4-stage biquad equalizer (high-pass, low shelf, parametric mid peak, high shelf) with smoothed output gain. Controls: high-pass (Hz), low gain (dB), mid frequency (Hz), mid gain (dB), high gain (dB), output gain (dB), bypass. |
| **Ducks Comp** | `compressor_processor.{h,cc}` | Dynamics compressor with parallel wet/dry mix. Controls: threshold (dB), ratio, attack (ms), release (ms), makeup gain (dB), mix (%), bypass. |
| **Ducks De-Esser** | `deesser_processor.{h,cc}` | Band-filtered sibilance detector and dynamic reducer. Controls: threshold (dB), frequency (Hz), range (dB), bypass. |
| **Ducks Limiter** | `limiter_processor.{h,cc}` | Lookahead peak limiter (144-sample lookahead delay line at 48 kHz). Controls: input gain (dB), ceiling (dB), release (ms), bypass. |
| **Ducks Utility** | `utility_processor.{h,cc}` | Channel gain, stereo balance, mono routing, and polarity control. Controls: smoothed gain (dB), pan (%), mono mode, phase invert, bypass. |

## Shared Primitives

- [`biquad.h`](biquad.h) — `BiquadCoeffs`, `BiquadFilter` (high-pass, low shelf, peak filter, and related biquad constructors), and `SmoothedValue<T>` for zipper-free gain transitions.
- [`builtin_dsp_node.h`](builtin_dsp_node.h) / `builtin_dsp_node.cc` — `BuiltinDspNode` base class plus lock-free atomic parameter types (`FloatParam`, `ChoiceParam`, `BoolParam`) and state serialization.
- [`builtin_registry.h`](builtin_registry.h) / `builtin_registry.cc` — Factory and catalog helpers for all 7 built-in DSP processors.

## Third-Party Dependencies

- **RNNoise** (`@rnnoise`, BSD-3-Clause) — neural voice noise suppression in `Ducks Denoise`.
- **PocketFFT** (`@pocketfft`, BSD-3-Clause) — real-time FFT for spectral noise reduction in `Ducks Denoise`.

## Building & Testing

```powershell
# Build the built-in DSP library
bazel build //audio/engine/builtin:builtin

# Run unit tests
bazel test --test_output=errors //audio/engine/builtin:builtin_dsp_test
```
