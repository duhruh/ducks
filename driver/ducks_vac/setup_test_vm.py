"""Helper for creating the isolated Hyper-V Windows 11 VM used by //driver/ducks_vac:ducks_vac_vm_e2e_test.

By default, streams Microsoft's pre-installed Windows 11 Enterprise evaluation VHDX
from the lazy Bazel `http_file` target `@windows_11_dev_vm//file` (WinDev2407Eval.HyperV.zip)
directly into `<vhdx-dir>/<name>.vhdx`, avoiding a manual Windows installation.
Pass `--iso <path>` instead if you prefer to install from your own Windows 11 ISO.
"""

import argparse
import os
import subprocess
import sys
import zipfile


CHUNK_BYTES = 4 * 1024 * 1024  # 4 MiB


def _ps(command: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command],
        capture_output=True,
        text=True,
    )


def _ps_quote(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def _find_runfile(suffix: str) -> str:
    roots = []
    for env_key in ("RUNFILES_DIR", "TEST_SRCDIR"):
        val = os.environ.get(env_key, "")
        if val and os.path.isdir(val):
            roots.append(val)
    if not roots:
        exe_dir = os.path.dirname(os.path.abspath(sys.argv[0]))
        candidate = exe_dir + ".runfiles"
        if os.path.isdir(candidate):
            roots.append(candidate)

    norm_suffix = suffix.replace("\\", "/")
    if not norm_suffix.startswith("/"):
        norm_suffix = "/" + norm_suffix
    for root in roots:
        for base, _, files in os.walk(root):
            for name in files:
                full = os.path.join(base, name)
                if full.replace("\\", "/").endswith(norm_suffix):
                    return full
    raise FileNotFoundError(f"Runfile ending with {norm_suffix!r} not found under {roots!r}")


def _extract_vhdx(zip_path: str, dest_vhdx: str) -> None:
    os.makedirs(os.path.dirname(dest_vhdx), exist_ok=True)
    with zipfile.ZipFile(zip_path, "r") as zf:
        vhdx_entries = [info for info in zf.infolist() if info.filename.lower().endswith(".vhdx")]
        if not vhdx_entries:
            raise RuntimeError(f"No .vhdx entry found inside {zip_path}")
        entry = vhdx_entries[0]
        total = entry.file_size
        print(
            f"[setup_test_vm] Extracting '{entry.filename}' ({total / (1024**3):.2f} GiB) -> {dest_vhdx}..."
        )
        extracted = 0
        last_pct = -1
        with zf.open(entry, "r") as src, open(dest_vhdx, "wb") as dst:
            while True:
                buf = src.read(CHUNK_BYTES)
                if not buf:
                    break
                dst.write(buf)
                extracted += len(buf)
                pct = int((extracted * 100) / total) if total > 0 else 100
                if pct >= last_pct + 5 or pct == 100:
                    last_pct = pct
                    print(f"  {pct:3d}% ({extracted / (1024**3):.2f} / {total / (1024**3):.2f} GiB)", flush=True)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--name", default="DucksDriverTest")
    parser.add_argument("--checkpoint", default="CleanTestSign")
    parser.add_argument(
        "--iso",
        default="",
        help="Optional path to a local Windows 11 ISO (overrides @windows_11_dev_vm VHDX).",
    )
    parser.add_argument("--vhdx-dir", default=r"C:\Hyper-V\DucksDriverTest")
    parser.add_argument("--memory-gb", type=int, default=4)
    parser.add_argument("--cpus", type=int, default=2)
    parser.add_argument("--force", action="store_true", help="Re-extract VHDX even if destination exists.")
    parser.add_argument("--check", action="store_true", help="Check Hyper-V readiness only.")
    args = parser.parse_args()

    check = _ps(
        f"""
$svc = Get-Service vmms -ErrorAction SilentlyContinue
Write-Host "Hyper-V vmms : $(if ($svc) {{ $svc.Status }} else {{ 'NOT INSTALLED' }})"
$vm = Get-VM -Name {_ps_quote(args.name)} -ErrorAction SilentlyContinue
Write-Host "VM exists    : $([bool]$vm)"
if ($vm) {{
    $snap = Get-VMSnapshot -VMName {_ps_quote(args.name)} -Name {_ps_quote(args.checkpoint)} -ErrorAction SilentlyContinue
    Write-Host "Checkpoint   : $([bool]$snap) ({args.checkpoint})"
}}
"""
    )
    print(check.stdout.strip())
    if args.check:
        return 0

    vhdx_path = os.path.join(args.vhdx_dir, f"{args.name}.vhdx")

    if args.iso:
        if not os.path.exists(args.iso):
            print(f"ERROR: ISO not found: {args.iso}", file=sys.stderr)
            return 1
        script = f"""
$ErrorActionPreference = 'Stop'
if (-not (Get-Service vmms -ErrorAction SilentlyContinue)) {{
    throw 'Hyper-V is not enabled. Run: Enable-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V -All (then reboot).'
}}
New-Item -ItemType Directory -Force -Path {_ps_quote(args.vhdx_dir)} | Out-Null
New-VM -Name {_ps_quote(args.name)} -Generation 2 -MemoryStartupBytes ({args.memory_gb}GB) -NewVHDPath {_ps_quote(vhdx_path)} -NewVHDSizeBytes 40GB -SwitchName 'Default Switch'
Set-VMProcessor -VMName {_ps_quote(args.name)} -Count {args.cpus}
Set-VMFirmware -VMName {_ps_quote(args.name)} -EnableSecureBoot Off
Add-VMDvdDrive -VMName {_ps_quote(args.name)} -Path {_ps_quote(os.path.abspath(args.iso))}
$dvd = Get-VMDvdDrive -VMName {_ps_quote(args.name)}
Set-VMFirmware -VMName {_ps_quote(args.name)} -FirstBootDevice $dvd
Write-Host "Created VM '{args.name}' from ISO with Secure Boot OFF (host Secure Boot untouched)."
"""
    else:
        if not os.path.exists(vhdx_path) or args.force:
            zip_path = _find_runfile("/WinDev2407Eval.HyperV.zip")
            _extract_vhdx(zip_path, vhdx_path)
        else:
            print(f"[setup_test_vm] Reusing existing VHDX: {vhdx_path} (pass --force to re-extract).")

        script = f"""
$ErrorActionPreference = 'Stop'
if (-not (Get-Service vmms -ErrorAction SilentlyContinue)) {{
    throw 'Hyper-V is not enabled. Run: Enable-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V -All (then reboot).'
}}
New-VM -Name {_ps_quote(args.name)} -Generation 2 -MemoryStartupBytes ({args.memory_gb}GB) -VHDPath {_ps_quote(vhdx_path)} -SwitchName 'Default Switch'
Set-VMProcessor -VMName {_ps_quote(args.name)} -Count {args.cpus}
Set-VMFirmware -VMName {_ps_quote(args.name)} -EnableSecureBoot Off
Write-Host "Created VM '{args.name}' from pre-installed Windows 11 VHDX with Secure Boot OFF (host Secure Boot untouched)."
"""

    res = _ps(script)
    if res.stdout:
        print(res.stdout)
    if res.stderr:
        print(res.stderr, file=sys.stderr)
    if res.returncode != 0:
        return res.returncode

    if args.iso:
        print(
            "\nNext steps:\n"
            f"  1. Start-VM -Name {args.name}; vmconnect localhost {args.name}\n"
            "  2. Finish Windows 11 setup inside the VM (create a local account with a password).\n"
            "  3. Inside the VM (Admin PowerShell):\n"
            "       bcdedit /set testsigning on\n"
            "       Restart-Computer\n"
            "  4. On host (Admin PowerShell), save clean snapshot:\n"
            f"       Stop-VM -Name {args.name} -Force\n"
            f"       Checkpoint-VM -Name {args.name} -SnapshotName {args.checkpoint}\n"
            "  5. Run the Bazel E2E VM test anytime:\n"
            "       bazel test --test_output=streamed --test_env=DUCKS_VM_USER=<user> --test_env=DUCKS_VM_PASS=<pass> //driver/ducks_vac:ducks_vac_vm_e2e_test\n"
        )
    else:
        print(
            "\nNext steps (WinDev2407Eval — Windows 11 Enterprise is already installed!):\n"
            f"  1. Start-VM -Name {args.name}; vmconnect localhost {args.name}\n"
            "  2. Inside the VM (Admin PowerShell), set a password for 'User' and enable Test Signing:\n"
            "       net user User ducks123\n"
            "       bcdedit /set testsigning on\n"
            "       Restart-Computer\n"
            "  3. On host (Admin PowerShell), save clean snapshot:\n"
            f"       Stop-VM -Name {args.name} -Force\n"
            f"       Checkpoint-VM -Name {args.name} -SnapshotName {args.checkpoint}\n"
            "  4. Run the Bazel E2E VM test anytime:\n"
            "       bazel test --test_output=streamed --test_env=DUCKS_VM_USER=User --test_env=DUCKS_VM_PASS=ducks123 //driver/ducks_vac:ducks_vac_vm_e2e_test\n"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
