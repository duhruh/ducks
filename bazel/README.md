# Ducks Custom Bazel Rules & Bzlmod Extensions (`//bazel`)

First-party Starlark rules, macros, runner scripts, and Bzlmod module extensions powering Ducks' unified Bazel 8 build across C++20, Node.js/Electron, Windows kernel drivers, Hyper-V VM tests, and Terraform.

## Files & Macros

| File | Exports | Purpose |
| --- | --- | --- |
| [`extensions.bzl`](extensions.bzl) | `ducks_deps` | Bzlmod module extension that hermetically fetches third-party archives and packages (`asio`, `portaudio`, `vst3_base`, `vst3_pluginterfaces`, `vst3_public_sdk`, `pocketfft`, `dr_libs`, `stb`, `toml11`, `node_addon_api`, `node_api_headers`, `electron_win_x64`, `rnnoise`, `windows_wdk_x64`, `windows_sdk_cpp`, lazy `windows_11_dev_vm`, `terraform_windows_amd64`, and `terraform_linux_amd64`). |
| [`rules.bzl`](rules.bzl) | `windows_def_to_import_lib`, `node_api_import_lib`, `node_native_module`, `native_js_binary`, `vite_env_file` | Generates Windows `.lib` import libraries from Node-API `.def` files; builds cross-platform ABI-stable N-API `.node` addons (`.dll` with `/DELAYLOAD:node.exe` on Windows, `.so` on POSIX); wraps `js_binary` with `//tools:js_launcher` on Windows to avoid `cmd.exe` batch Ctrl-C traps; generates Vite `.env` files from Bazel `BuildSettingInfo` flags. |
| [`terraform.bzl`](terraform.bzl) & [`terraform_runner.py`](terraform_runner.py) | `terraform_workspace` | Defines `fmt_test` plus manual `fmt`, `validate`, `plan`, `apply`, and `<name>` (raw Terraform passthrough) targets backed by the Bazel-fetched Terraform binary. Injects Bazel-built executables into Terraform via environment variables so `local-exec` never calls raw scripts. |
| [`vm_test.bzl`](vm_test.bzl) & [`vm_test_runner.py`](vm_test_runner.py) | `windows_vm_test` | Defines manual, local, exclusive, non-sandboxed Hyper-V VM end-to-end tests executed via PowerShell Direct (configured with `DUCKS_VM_BACKEND`, `DUCKS_VM_NAME`, `DUCKS_VM_CHECKPOINT`, `DUCKS_VM_USER`, `DUCKS_VM_PASS`, and `DUCKS_VM_KEEP_ON_FAIL`). Used by `//driver/ducks_vac` to validate kernel driver installation and loopback audio in an isolated Windows VM. |

## Usage Notes

- Per repository policy, all builds, tests, helper scripts, and automation tools are declared and invoked through Bazel targets.
- Do not run `bazel run //infra:apply` locally for routine changes; infrastructure applies run via GitHub Actions on merge to `main`. See [infra/README.md](../infra/README.md).
