# Ducks Virtual Audio Driver (`ducks_vac`)

First-party WDM / PortCls WaveRT kernel-mode virtual audio driver for Ducks Studio Mixer.

## Architecture

`ducks_vac` follows the Microsoft SysVAD PortCls/WaveRT architecture and bridges kernel-mode audio streams directly to Ducks' user-mode `VirtualDriverBridge` (`audio/ducks/mixer/virtual_driver_bridge.h`) via lock-free shared-memory ring buffers pinned into non-paged memory.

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
   Ducks Studio Mixer Engine (C++20 / JUCE 8)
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

- [`shared_ring.h`](shared_ring.h) — Binary-compatible 40-byte ring header and lock-free SPSC read/write helpers.
- [`endpoints.h`](endpoints.h) — Static catalog of all 5 endpoints, GUIDs, names, and shared section paths.
- [`driver.cpp`](driver.cpp) — `DriverEntry`, `PcInitializeAdapterDriver`, `AddDevice`, PnP/Power dispatch.
- [`adapter.cpp`](adapter.cpp) — Registers all 5 paired WaveRT + Topology subdevices and physical pin connections.
- [`miniport_wavert.cpp`](miniport_wavert.cpp) — WaveRT miniport and stream (`GetDescription`, `DataRangeIntersection`, QPC drift-locked timer, notification event list, DACL-protected & MDL-pinned shared-memory bridge).
- [`miniport_topology.cpp`](miniport_topology.cpp) — Minimal pass-through Topology miniport exposing `KSNODETYPE_SPEAKER` / `KSNODETYPE_MICROPHONE` bridge pins and `KSPROPERTY_JACK_DESCRIPTION` (`IsConnected = TRUE`).
- [`ducks_vac.inf`](ducks_vac.inf) — `MEDIA` class INF installing `Ducks Virtual Audio Driver` on `ROOT\DucksVac`.
- [`ducks_vac.vcxproj`](ducks_vac.vcxproj) / [`packages.config`](packages.config) / [`Directory.Build.props`](Directory.Build.props) — Portable MSBuild project consuming `Microsoft.Windows.WDK.x64` via NuGet (no standalone WDK MSI required).
- [`ducks_vac.ddf`](ducks_vac.ddf) — MakeCab directive for Microsoft Partner Center submission.
- [`build-driver.ps1`](build-driver.ps1) — Auto-restores WDK NuGet packages, builds `ducks_vac.sys`, stamps `DriverVer`, runs `InfVerif` + `Inf2Cat`, optionally test-signs (`-TestSign`) and builds Partner Center `.cab` (`-BuildCab`).

## Building Locally (No Standalone WDK Installer Needed)

```powershell
# Compile Release|x64, validate INF, generate catalog, test-sign (user store only), and build Partner Center .cab
.\driver\ducks_vac\build-driver.ps1 -Configuration Release -Platform x64 -TestSign -BuildCab
```

Outputs land in `driver\ducks_vac\out\x64\Release\`:
- `ducks_vac.sys`
- `ducks_vac.cat`
- `ducks_vac.inf` (stamped with current UTC `DriverVer`)
- `ducks_vac.pdb`
- `ducks_vac_test.cer` (when `-TestSign` is passed)
- `ducks_vac_submission.cab` (when `-BuildCab` is passed)

## Local VM / Test-Signing Installation

> **Warning:** Enabling Windows Test Signing requires Secure Boot disabled and causes kernel anti-cheat games (Vanguard, FACEIT, EA AntiCheat) to refuse to launch. Test in a Windows 11 VM or dedicated dev machine.

```powershell
# Administrator PowerShell (once, then reboot)
bcdedit /set testsigning on

# Build native SetupAPI installer
bazel build //tools/ducks_vac_installer:ducks-vac-installer

# Trust the local test certificate (once)
.\bazel-bin\tools\ducks_vac_installer\ducks-vac-installer.exe --trust-test-cert .\driver\ducks_vac\out\x64\Release\ducks_vac_test.cer

# Install ROOT\DucksVac and all 5 endpoints
.\bazel-bin\tools\ducks_vac_installer\ducks-vac-installer.exe --install .\driver\ducks_vac\out\x64\Release\ducks_vac.inf

# Uninstall cleanly
.\bazel-bin\tools\ducks_vac_installer\ducks-vac-installer.exe --uninstall
```

## Public Distribution & Microsoft Partner Center Signing

Modern Windows 10/11 machines with Secure Boot enabled only load Microsoft-signed kernel drivers:

1. Obtain an **EV Code Signing Certificate** from a Microsoft-trusted CA (DigiCert, Sectigo, SSL.com, etc.). *(Azure Trusted Signing cannot be used for Hardware Dev Center kernel submissions.)*
2. Enroll your organization in **Microsoft Partner Center (Hardware Dev Center)**.
3. Download `ducks-vac-partner-center-cab-x64` from the `Ducks Virtual Audio Driver` GitHub Actions workflow (or run `build-driver.ps1 -BuildCab`).
4. Sign `ducks_vac_submission.cab` with your EV certificate using `signtool.exe`.
5. Upload the signed `.cab` to Partner Center → Hardware → Driver submissions (Attestation Signing).
6. Download the Microsoft-signed `ducks_vac.sys` + `ducks_vac.cat` + `ducks_vac.inf`, place them under `driver/ducks_vac/signed/` (or set `DUCKS_VAC_SIGNED_ZIP_URL` in GitHub repo variables), and the release workflow will bundle them into `Ducks-win-Setup.exe` automatically.
