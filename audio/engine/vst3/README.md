# Ducks VST3 Host, Scanner & State Codec (`//audio/engine/vst3`)

First-party C++20 VST3 plugin scanning, hosting, and state serialization layer built directly on the MIT-licensed Steinberg VST3 SDK (`@vst3_base`, `@vst3_pluginterfaces`, `@vst3_public_sdk`), with zero dependencies on gRPC, Protobuf, or the Ducks daemon.

> VST is a registered trademark of Steinberg Media Technologies GmbH.

## Targets & Files

| Target | Files | Responsibility |
| --- | --- | --- |
| `//audio/engine/vst3:vst3_scanner` | `vst3_scanner.{h,cc}` | `Vst3Scanner` — discovers `.vst3` bundles and files across configured directories, caches loaded `VST3::Hosting::Module::Ptr` handles, probes `PluginDescription` metadata, and looks up `ClassInfo` by class ID hex. |
| `//audio/engine/vst3:vst3_host` | `vst3_host.{h,cc}` | `Vst3Processor` (implements `ducks::AudioProcessor`) — creates and manages `PlugProvider`, `IComponent`, `IAudioProcessor`, `IEditController`, bus configuration, pre-allocated real-time `HostProcessData` buffers (zero allocations in steady-state `process()`), cached `IMidiMapping` CC/AfterTouch/PitchBend routing, `IComponentHandler` UI parameter queues, and `createVst3PlugView()` for native editor embedding. |
| `//audio/engine/vst3:vst3_state` | `vst3_state.{h,cc}` | `encodeVst3StateBase64`, `decodeVst3StateBase64`, and `decodeVst3StateBytes` — packs dual `componentState` and `controllerState` chunks into the native `DKV3` binary envelope and decodes 4 formats (see below). |
| `//audio/engine/vst3:vst3_state_test` | `vst3_state_test.cc` | Unit tests covering `DKV3` round-tripping and multi-format fallback decoding. |
| `//audio/engine/vst3:test_gain_vst3` | `test_vst3_plugin.cc` | Minimal first-party compiled VST3 plugin DLL copied to `test_gain.vst3` for automated hosting tests. |

## State Envelope Format (`vst3_state`)

- **Encoding**: packs `componentState` and `controllerState` into the `DKV3` binary envelope (`"DKV3"` magic + `uint32` LE `compLen` + `compBytes` + `uint32` LE `ctrlLen` + `ctrlBytes`) and Base64-encodes the result.
- **Decoding (4-tier detection)**:
  1. Native `DKV3` envelope.
  2. Legacy binary XML envelope (magic `0x21324356`) or plain UTF-8 XML containing `IComponent` / `IEditController` / `VST3Preset` data.
  3. Steinberg `.vstpreset` binary container (`"VST3"` header with `Comp` / `Cont` chunks).
  4. Raw opaque bytes fallback (assigned to `componentState`).

## Lifetime Note

In `Vst3Processor`, the `module_` member is intentionally declared first so reverse-order destruction terminates and releases all COM interfaces and `PlugProvider` before the plugin DLL is unloaded.

## Building & Testing

```powershell
# Build all VST3 targets (including test_gain.vst3)
bazel build //audio/engine/vst3/...

# Run state codec unit tests
bazel test --test_output=errors //audio/engine/vst3:vst3_state_test
```
