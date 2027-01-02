# Ducks Virtual Audio Driver Installer (`//tools/ducks_vac_installer`)

First-party native Win32 C++ CLI (`ducks-vac-installer.exe`) bundled inside the Electron desktop app to inspect, install, upgrade, and uninstall the `ROOT\DucksVac` virtual audio driver using Windows SetupAPI, NewDev, CfgMgr32, WinTrust, and CryptoAPI.

See [driver/ducks_vac/README.md](../../driver/ducks_vac/README.md) for the kernel driver architecture and shared-memory ring layout.

## CLI Commands

All commands emit a structured JSON result to stdout (and optionally to `--output-file <path>`).

| Command | Elevation | Description |
| --- | --- | --- |
| `--status [--inf <path>]` | No | Reports device node status, installed driver version, Windows Test Signing state, and optional INF signature status. Default when no command flag is supplied. |
| `--install <inf>` | Administrator | Stages the INF/CAT/SYS package via SetupAPI/NewDev and creates or updates the `ROOT\DucksVac` device node. |
| `--uninstall` | Administrator | Removes active `ROOT\DucksVac` device nodes and cleans up matching OEM INF packages (`SetupUninstallOEMInfW`). |
| `--trust-test-cert <cer>` | Administrator | Parses an X.509 `.cer` file and adds it to `LocalMachine\ROOT` and `LocalMachine\TrustedPublisher` for local/VM test-signed driver workflows. |
| `--output-file <path>` | — | Writes the JSON result payload to `<path>` (used when spawned elevated via UAC without stdout redirection). |

## Building

```powershell
bazel build //tools/ducks_vac_installer:ducks-vac-installer
```

Output binary: `bazel-bin/tools/ducks_vac_installer/ducks-vac-installer.exe`.
