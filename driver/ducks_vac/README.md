# Ducks Virtual Audio Driver (`ducks_vac`)

First-party WDM / PortCls WaveRT kernel-mode virtual audio driver for Ducks Studio Mixer, built **exclusively with Bazel** (`//driver/ducks_vac/...`).

## Architecture

`ducks_vac` follows the Microsoft SysVAD PortCls/WaveRT architecture and bridges kernel-mode audio streams directly to Ducks' user-mode `VirtualDriverBridge` (`audio/engine/mixer/virtual_driver_bridge.h`) via lock-free shared-memory ring buffers pinned into non-paged memory.

```
Windows Apps / Games / OBS / Discord
          │
          ▼  (WASAPI / WaveRT cyclic DMA buffer, 48 kHz stereo float32)
   ducks_vac.sys  (PortCls + CMiniportWaveRT + CMiniportTopology)
          │
          ▼  (Pinned MDL + user-accessible DACL, 8192-frame SPSC float32 ring)
   \BaseNamedObjects\DucksVac_*   ◄──►   Global\DucksVac_*
          ▲
          │  (VirtualDriverBridge user-mode mapping inside MixerEngine)
   Ducks Studio Mixer Engine (C++20 Native Ducks Engine)
```

### Virtual Audio Endpoints (`endpoints.h` & `ducks_vac.inf`)

| Friendly Name | Direction | Wave Subdevice | Shared Section (User / Kernel) |
|---|---|---|---|
| **Ducks Microphone** | Capture (to OS) | `DucksWaveMic` | `Global\DucksVac_Mic` / `\BaseNamedObjects\DucksVac_Mic` |
| **Ducks Game** | Render (from OS) | `DucksWaveGame` | `Global\DucksVac_Game` / `\BaseNamedObjects\DucksVac_Game` |
| **Ducks Chat** | Render (from OS) | `DucksWaveChat` | `Global\DucksVac_Chat` / `\BaseNamedObjects\DucksVac_Chat` |
| **Ducks Media** | Render (from OS) | `DucksWaveMedia` | `Global\DucksVac_Media` / `\BaseNamedObjects\DucksVac_Media` |
| **Ducks Stream** | Capture (to OS) | `DucksWaveStream` | `Global\DucksVac_Stream` / `\BaseNamedObjects\DucksVac_Stream` |

## File Layout

- [`BUILD`](BUILD) & [`driver.bzl`](driver.bzl) — Hermetic Bazel kernel driver rule compiling against `@windows_wdk_x64` and `@windows_sdk_cpp` (fetched directly from NuGet.org via `bazel/extensions.bzl`).
- [`shared_ring.h`](shared_ring.h) — Binary-compatible 40-byte ring header and lock-free SPSC read/write helpers.
- [`endpoints.h`](endpoints.h) — Static catalog of all 5 endpoints, GUIDs, names, and shared section paths.
- [`driver.cpp`](driver.cpp) — `DriverEntry`, `PcInitializeAdapterDriver`, `AddDevice`, PnP/Power dispatch.
- [`adapter.cpp`](adapter.cpp) — Registers all 5 paired WaveRT + Topology subdevices and physical pin connections.
- [`miniport_wavert.cpp`](miniport_wavert.cpp) — WaveRT miniport and stream (`GetDescription`, `DataRangeIntersection`, QPC drift-locked timer, notification event list, DACL-protected & MDL-pinned shared-memory bridge).
- [`miniport_topology.cpp`](miniport_topology.cpp) — Minimal pass-through Topology miniport exposing `KSNODETYPE_SPEAKER` / `KSNODETYPE_MICROPHONE` bridge pins and `KSPROPERTY_JACK_DESCRIPTION` (`IsConnected = TRUE`).
- [`ducks_vac.inf`](ducks_vac.inf) — `MEDIA` class INF installing `Ducks Virtual Audio Driver` on `ROOT\DucksVac`.
- [`ducks_vac.ddf`](ducks_vac.ddf) — MakeCab directive for Microsoft Partner Center submission.
- [`stamp_inf.py`](stamp_inf.py), [`infverif_test.py`](infverif_test.py), [`build_cat.py`](build_cat.py), [`build_cab.py`](build_cab.py), [`test_sign.py`](test_sign.py) — Bazel helper scripts.

## Building & Validating with Bazel

No standalone WDK installer, MSBuild, or NuGet CLI is required — Bazel fetches and caches the WDK/SDK packages hermetically:

```powershell
# Run InfVerif /w validation
bazel test --test_output=errors //driver/ducks_vac/...

# Build ducks_vac.sys, ducks_vac.pdb, stamped ducks_vac.inf, ducks_vac.cat, and unsigned ducks_vac_submission.cab
bazel build //driver/ducks_vac:package

# Optional: self-sign a copy in Cert:\CurrentUser\My for local/VM Test Signing
# (never touches bcdedit, Secure Boot, or LocalMachine certificate stores)
bazel run //driver/ducks_vac:test_sign -- --out bazel-bin/driver/ducks_vac/test-signed
```

## Local VM / Test-Signing Installation

For CLI usage and flags of the bundled SetupAPI installer (`ducks-vac-installer.exe`), see [tools/ducks_vac_installer/README.md](../../tools/ducks_vac_installer/README.md).

> **Warning:** Enabling Windows Test Signing requires Secure Boot disabled and causes kernel anti-cheat games (Vanguard, FACEIT, EA AntiCheat) to refuse to launch. Test in a Windows 11 VM (e.g. Hyper-V with a Checkpoint) or create a System Restore Point first.

```powershell
# Administrator PowerShell (once, then reboot)
bcdedit /set testsigning on

# Build native SetupAPI installer
bazel build //tools/ducks_vac_installer:ducks-vac-installer

# Trust the local test certificate (once)
.\bazel-bin\tools\ducks_vac_installer\ducks-vac-installer.exe --trust-test-cert .\bazel-bin\driver\ducks_vac\test-signed\ducks_vac_test.cer

# Install ROOT\DucksVac and all 5 endpoints
.\bazel-bin\tools\ducks_vac_installer\ducks-vac-installer.exe --install .\bazel-bin\driver\ducks_vac\test-signed\ducks_vac.inf

# Uninstall cleanly
.\bazel-bin\tools\ducks_vac_installer\ducks-vac-installer.exe --uninstall
```

## Automated End-to-End VM Testing (`windows_vm_test`)

Ducks includes a reusable Bazel macro (`//bazel:vm_test.bzl`) that restores a clean Hyper-V Windows 11 checkpoint, copies the freshly built & test-signed driver over **PowerShell Direct** (no SSH or host Secure Boot changes required), installs `ducks_vac.sys`, verifies all 5 endpoints + live WASAPI Capture/Render audio via `ducks_vac_e2e_probe.exe`, uninstalls cleanly, and reverts the VM checkpoint (saving minidumps on failure).

```powershell
# 1. One-time: enable Hyper-V on Windows 11 Pro (Admin PowerShell, then reboot)
Enable-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V -All

# 2. One-time: auto-download Microsoft's pre-installed Windows 11 Hyper-V VHDX
#    (lazy Bazel http_file @windows_11_dev_vm, ~21.7 GB — NEVER fetched by CI or normal builds)
#    and create the isolated VM with Secure Boot OFF on the VM only:
bazel run //driver/ducks_vac:setup_test_vm
#    (Or pass `-- --iso <path-to-Windows11.iso>` to use your own ISO instead.)

# 3. Boot VM once, set a guest password & enable testsigning, then snapshot:
#    (inside VM) net user User ducks123; bcdedit /set testsigning on; Restart-Computer
#    (on host)   Stop-VM -Name DucksDriverTest -Force; Checkpoint-VM -Name DucksDriverTest -SnapshotName CleanTestSign

# 4. Run the full E2E driver test via Bazel anytime:
bazel test --test_output=streamed `
  --test_env=DUCKS_VM_USER=User `
  --test_env=DUCKS_VM_PASS=ducks123 `
  //driver/ducks_vac:ducks_vac_vm_e2e_test
```

## Public Distribution & Microsoft Partner Center Signing

Modern Windows 10/11 machines with Secure Boot enabled only load Microsoft-signed kernel drivers:

1. Obtain an **EV Code Signing Certificate** from a Microsoft-trusted CA (DigiCert, Sectigo, SSL.com, etc.). *(Azure Trusted Signing cannot be used for Hardware Dev Center kernel submissions.)*
2. Enroll your organization in **Microsoft Partner Center (Hardware Dev Center)**.
3. Download `ducks-vac-partner-center-cab-x64` from the `Ducks Virtual Audio Driver` GitHub Actions workflow (or build `bazel build //driver/ducks_vac:partner_center_cab`).
4. Sign `ducks_vac_submission.cab` with your EV certificate using `signtool.exe`.
5. Upload the signed `.cab` to Partner Center → Hardware → Driver submissions (Attestation Signing).
6. Place the returned Microsoft-signed `ducks_vac.sys`, `ducks_vac.cat`, and `ducks_vac.inf` in `driver/ducks_vac/signed/` (or set `DUCKS_VAC_SIGNED_ZIP_URL` in GitHub repo variables) so `Ducks-win-Setup.exe` bundles them automatically.
