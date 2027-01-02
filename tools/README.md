# Ducks Repository Tooling (`//tools`)

First-party Bazel-managed developer, release, CI, and installer tools. Per repository policy, every helper tool is declared and invoked as a Bazel target.

## Targets in `//tools`

| Target | Source | Purpose |
| --- | --- | --- |
| `//tools:bump_version` | `bump-version.mjs` | Synchronizes semver across `MODULE.bazel`, `ui/package.json`, `audio/server/main.cc`, `docs/index.html`, `docs/docs.html`, and `docs/version.js`. |
| `//tools:version_sync_test` | `bump-version.mjs` (`--check`) | `js_test` verifying that all 6 versioned files match. |
| `//tools:js_launcher` | `js_launcher.cc` | Native Win32 C++ executable used by `native_js_binary` (`//bazel:rules.bzl`) to launch Node.js directly on Windows without `cmd.exe` batch Ctrl-C traps. |
| `//tools:go_driver` | `gopackagesdriver.go` | `GOPACKAGESDRIVER` wrapper delegating to `@io_bazel_rules_go//go/tools/gopackagesdriver` for Go IDE (`gopls`) integration. |

`generate-default-sounds.mjs` is also stored in this directory as a helper for generating starter soundboard WAV assets under `ui/public/sounds/`.

## Subpackages

- [tools/ducks_vac_installer/README.md](ducks_vac_installer/README.md) — Native Win32 SetupAPI installer for the `ROOT\DucksVac` virtual audio driver (`//tools/ducks_vac_installer:ducks-vac-installer`).
- [tools/r2_cache_proxy/README.md](r2_cache_proxy/README.md) — Zero-dependency Node.js AWS SigV4 HTTP proxy bridging Bazel remote cache to Cloudflare R2 (`//tools/r2_cache_proxy:r2_cache_proxy`).

## Common Commands

```powershell
# Bump repository version across all 6 synchronized files
bazel run //tools:bump_version -- <patch|minor|major|X.Y.Z>

# Verify version synchronization
bazel test --test_output=errors //tools:version_sync_test

# Run all tool tests (including r2_cache_proxy_test)
bazel test --test_output=errors //tools/...
```
