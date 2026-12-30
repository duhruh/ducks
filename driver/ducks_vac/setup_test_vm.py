"""Helper for creating the isolated Hyper-V Windows 11 VM used by //driver/ducks_vac:ducks_vac_vm_e2e_test."""

import argparse
import os
import subprocess
import sys


def _ps(command: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command],
        capture_output=True,
        text=True,
    )


def _ps_quote(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--name", default="DucksDriverTest")
    parser.add_argument("--checkpoint", default="CleanTestSign")
    parser.add_argument("--iso", default="", help="Path to Windows 11 ISO image.")
    parser.add_argument("--vhdx-dir", default=r"C:\Hyper-V\DucksDriverTest")
    parser.add_argument("--memory-gb", type=int, default=4)
    parser.add_argument("--cpus", type=int, default=2)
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

    if not args.iso or not os.path.exists(args.iso):
        print(
            "\nPass --iso <path-to-Windows11.iso> to create the VM.\n"
            "First enable Hyper-V on Windows 11 Pro (Administrator PowerShell, then reboot):\n"
            "  Enable-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V -All\n",
            file=sys.stderr,
        )
        return 1

    vhdx_path = os.path.join(args.vhdx_dir, f"{args.name}.vhdx")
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
Write-Host "Created VM '{args.name}' with Secure Boot OFF (host Secure Boot untouched)."
"""
    res = _ps(script)
    if res.stdout:
        print(res.stdout)
    if res.stderr:
        print(res.stderr, file=sys.stderr)
    if res.returncode != 0:
        return res.returncode

    print(
        "\nNext steps:\n"
        f"  1. Start-VM -Name {args.name}; vmconnect localhost {args.name}\n"
        "  2. Finish Windows 11 setup inside the VM (create a local account with a password).\n"
        "  3. Inside the VM (Admin PowerShell):\n"
        "       bcdedit /set testsigning on\n"
        "       Restart-Computer\n"
        f"  4. On host (Admin PowerShell), save clean snapshot:\n"
        f"       Stop-VM -Name {args.name} -Force\n"
        f"       Checkpoint-VM -Name {args.name} -SnapshotName {args.checkpoint}\n"
        "  5. Run the Bazel E2E VM test anytime:\n"
        "       bazel test --test_output=streamed --test_env=DUCKS_VM_USER=<user> --test_env=DUCKS_VM_PASS=<pass> //driver/ducks_vac:ducks_vac_vm_e2e_test\n"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
