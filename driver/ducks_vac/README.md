# Ducks Virtual Audio Driver (`ducks_vac`)

Phase 2 first-party WDM / PortCls WaveRT virtual audio driver source kit for Ducks Studio Mixer.

> **Status:** Source kit only — intentionally **not** wired into the Bazel build because compiling kernel-mode `.sys` drivers requires the Windows Driver Kit (WDK) and MSBuild toolchain.

## Architecture

`ducks_vac` follows the Microsoft SysVAD PortCls/WaveRT architecture and bridges kernel-mode audio streams directly to Ducks' user-mode `VirtualDriverBridge` (`audio/ducks/mixer/virtual_driver_bridge.h`) via lock-free shared-memory ring buffers.

```
Windows Apps / Games / OBS / Discord
          │
          ▼  (WASAPI / WaveRT cyclic DMA buffer, 48 kHz stereo float32)
   ducks_vac.sys  (PortCls + CMiniportWaveRT + CMiniportWaveRTStream)
          │
          ▼  (40-byte DucksVacSharedHeader + 8192-frame SPSC float32 ring)
   \BaseNamedObjects\DucksVac_*   ◄──►   Global\DucksVac_*
          ▲
          │  (VirtualDriverBridge user-mode mapping)
   Ducks Studio Mixer Engine (C++20 / JUCE 8)
```

### Shared-Memory Contract (`shared_ring.h`)

- **Magic:** `0x4B435544u` (`'DUCK'` little-endian)
- **Version:** `1`
- **Format:** `48000 Hz`, `2 channels`, interleaved `float32`
- **Capacity:** `8192 frames` (~170 ms ring headroom; WaveRT notifies every `10 ms` / `480 frames`)
- **Header size:** `40 bytes` (`DucksVacSharedHeader`: `magic`, `version`, `sampleRate`, `channels`, `capacityFrames`, `reserved`, `writeFrame`, `readFrame`)
- **Total section size:** `40 + (8192 * 2 * 4) = 65,576 bytes`

### Virtual Audio Endpoints (`endpoints.h` & `ducks_vac.inf`)

| Friendly Name | Direction | Wave Subdevice | Shared Section (User / Kernel) |
|---|---|---|---|
| **Ducks Microphone** | Capture (to OS) | `DucksWaveMic` | `Global\DucksVac_Mic` / `\BaseNamedObjects\DucksVac_Mic` |
| **Ducks Game** | Render (from OS) | `DucksWaveGame` | `Global\DucksVac_Game` / `\BaseNamedObjects\DucksVac_Game` |
| **Ducks Chat** | Render (from OS) | `DucksWaveChat` | `Global\DucksVac_Chat` / `\BaseNamedObjects\DucksVac_Chat` |
| **Ducks Media** | Render (from OS) | `DucksWaveMedia` | `Global\DucksVac_Media` / `\BaseNamedObjects\DucksVac_Media` |
| **Ducks Stream** | Capture (to OS) | `DucksWaveStream` | `Global\DucksVac_Stream` / `\BaseNamedObjects\DucksVac_Stream` |

## File Layout

- [`shared_ring.h`](shared_ring.h) — Binary-compatible ring header and lock-free SPSC read/write helpers (kernel + user mode).
- [`endpoints.h`](endpoints.h) — Static catalog of the 5 endpoints, GUIDs, names, and shared section paths.
- [`driver.cpp`](driver.cpp) — `DriverEntry`, `PcInitializeAdapterDriver`, `AddDevice`, PnP/Power dispatch wrapper.
- [`adapter.cpp`](adapter.cpp) — PortCls adapter startup registering all 5 WaveRT + Topology subdevice pairs and physical pin connections.
- [`miniport_wavert.cpp`](miniport_wavert.cpp) — WaveRT miniport and notification stream mapping each endpoint to its shared-memory ring buffer via a DPC timer.
- [`ducks_vac.inf`](ducks_vac.inf) — `MEDIA` class INF installing `Ducks Virtual Audio Driver` on `ROOT\DucksVac` and exposing all 5 endpoints.
- [`build-driver.ps1`](build-driver.ps1) — PowerShell helper to detect WDK, build via MSBuild, generate `.cat`, self-sign for Test Signing, and print install commands.

## Prerequisites

1. **Visual Studio 2022** with the **Desktop development with C++** workload.
2. **Windows 11 Driver Kit (WDK)** matching your installed Windows SDK version.
3. A dedicated `.vcxproj` (modeled on the Microsoft [SysVAD sample](https://github.com/microsoft/Windows-driver-samples/tree/main/audio/sysvad)) referencing `portcls.lib`, `ksguid.lib`, and `stdunk.lib`.
4. Implement the paired `IMiniportTopology` filter in `DucksVacCreateMiniportTopologyPlaceholder` and static `PCFILTER_DESCRIPTOR` in `CMiniportWaveRTDucksVac::GetDescription` (see inline comments in `adapter.cpp` and `miniport_wavert.cpp`).

## Local Development & Test Signing

Check your toolchain:

```powershell
.\driver\ducks_vac\build-driver.ps1 -CheckOnly
```

Build, catalog, and self-sign with a local test certificate:

```powershell
.\driver\ducks_vac\build-driver.ps1 -ProjectPath .\driver\ducks_vac\ducks_vac.vcxproj -Configuration Release -Platform x64
```

### Enable Windows Test Signing (Administrator PowerShell)

```powershell
bcdedit /set testsigning on
# Reboot Windows once after enabling Test Signing
```

Trust the generated test certificate (once):

```powershell
certutil -addstore Root .\driver\ducks_vac\out\x64\Release\ducks_vac_test.cer
certutil -addstore TrustedPublisher .\driver\ducks_vac\out\x64\Release\ducks_vac_test.cer
```

### Install via `pnputil` (and create `ROOT\DucksVac`)

```powershell
# Add and stage the driver package in the Driver Store
pnputil /add-driver .\driver\ducks_vac\out\x64\Release\ducks_vac.inf /install

# Create the root-enumerated virtual audio device node (devcon.exe ships with WDK)
devcon install .\driver\ducks_vac\out\x64\Release\ducks_vac.inf ROOT\DucksVac
```

### Uninstall

```powershell
# Remove the virtual device node
devcon remove ROOT\DucksVac

# Find the published oemXX.inf name and remove it from the Driver Store
pnputil /enum-drivers
pnputil /delete-driver oemXX.inf /uninstall /force

# Optional: disable Test Signing when finished developing
bcdedit /set testsigning off
```

## Public Distribution & Production Signing

Modern Windows 10/11 (with Secure Boot enabled) blocks self-signed and cross-signed kernel drivers. Before shipping `ducks_vac.sys` publicly inside the Ducks installer:

1. **Acquire an EV Code Signing Certificate** from a Microsoft-trusted Certificate Authority (DigiCert, Sectigo, SSL.com, etc.) with a hardware token / HSM or cloud HSM (Azure Trusted Signing).
2. **Register with Microsoft Partner Center (Hardware Dev Center)** using the same EV certificate and complete organization verification.
3. **Build a Release driver package** (`ducks_vac.sys`, `ducks_vac.inf`, `ducks_vac.pdb`, generated `.cat`).
4. **Package into a `.cab` submission** using `makecab.exe` and a `.ddf` directive file.
5. **Submit for Attestation Signing** (or full WHQL/HLK certification if targeting Windows Update distribution) in Partner Center Hardware Dev Center.
   - Sign the `.cab` with your EV certificate via `signtool.exe`.
   - Upload the signed `.cab` to Partner Center -> Hardware -> Driver submissions.
   - Download the Microsoft-signed `.sys` and `.cat` files returned by Partner Center.
6. **Bundle the Microsoft-signed package** (`ducks_vac.sys`, `ducks_vac.inf`, `ducks_vac.cat`) with the Ducks installer and install/upgrade via `pnputil` during elevated setup.

## Security & Session Notes

- **Object DACL:** In `miniport_wavert.cpp`, `OpenOrCreateSharedRing()` currently passes a null `SECURITY_DESCRIPTOR` placeholder. Production builds **must** apply an explicit DACL allowing the interactive user session (`VirtualDriverBridge`) to open `Global\DucksVac_*` with `SECTION_MAP_READ | SECTION_MAP_WRITE | SECTION_QUERY` without running Ducks as Administrator.
- **DISPATCH_LEVEL safety:** The DPC timer callback uses exact `float32` `memcpy` directly from/to the WaveRT cyclic buffer to avoid floating-point register corruption in kernel mode.
