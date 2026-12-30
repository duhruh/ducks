"""Bazel test runner executing guest scripts inside an isolated Windows Hyper-V VM.

Supports:
  - DUCKS_VM_BACKEND=hyperv (default): Restore checkpoint -> Start VM -> PowerShell Direct
    copy to C:\\DucksTest -> run guest script -> collect minidumps on failure -> restore.
  - DUCKS_VM_BACKEND=dryrun: Stage all runfiles (and optionally test-sign driver binaries in a
    temp directory) without touching Hyper-V, host bcdedit, Secure Boot, or LocalMachine stores.
"""

import argparse
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
import time


def _runfiles_roots():
    roots = []
    for env_key in ("TEST_SRCDIR", "RUNFILES_DIR"):
        val = os.environ.get(env_key, "")
        if val and os.path.isdir(val):
            roots.append(val)
    if not roots:
        exe_dir = os.path.dirname(os.path.abspath(sys.argv[0]))
        candidate = exe_dir + ".runfiles"
        if os.path.isdir(candidate):
            roots.append(candidate)
    return roots


def _find_runfile(suffix: str) -> str:
    norm_suffix = suffix.replace("\\", "/")
    if not norm_suffix.startswith("/"):
        norm_suffix = "/" + norm_suffix
    for root in _runfiles_roots():
        for base, _, files in os.walk(root):
            for name in files:
                full = os.path.join(base, name)
                if full.replace("\\", "/").endswith(norm_suffix):
                    return full
    raise FileNotFoundError(f"Runfile ending with {norm_suffix!r} not found.")


def _copy_writable(src: str, dst: str) -> None:
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if os.path.exists(dst):
        os.chmod(dst, stat.S_IWRITE | stat.S_IREAD)
    shutil.copy2(src, dst)
    os.chmod(dst, stat.S_IWRITE | stat.S_IREAD)


def _test_sign_in_dir(stage_dir: str, cert_subject: str) -> None:
    sys_path = os.path.join(stage_dir, "ducks_vac.sys")
    cat_path = os.path.join(stage_dir, "ducks_vac.cat")
    cer_path = os.path.join(stage_dir, "ducks_vac_test.cer")
    signtool = _find_runfile("/signtool.exe")

    ps_script = f"""
$ErrorActionPreference = 'Stop'
$subject = '{cert_subject.replace("'", "''")}'
$cert = Get-ChildItem -Path 'Cert:\\CurrentUser\\My' -CodeSigningCert -ErrorAction SilentlyContinue |
    Where-Object {{ $_.Subject -eq $subject -and $_.NotAfter -gt (Get-Date) }} |
    Select-Object -First 1
if (-not $cert) {{
    $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject $subject -CertStoreLocation 'Cert:\\CurrentUser\\My' -HashAlgorithm SHA256 -NotAfter (Get-Date).AddYears(2)
}}
Export-Certificate -Cert $cert -FilePath '{cer_path.replace("'", "''")}' -Force | Out-Null
Write-Output $cert.Thumbprint
"""
    proc = subprocess.run(
        ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_script],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"Failed creating/exporting test cert:\n{proc.stdout}\n{proc.stderr}")
    thumbprint = proc.stdout.strip().splitlines()[-1].strip()

    for target in (sys_path, cat_path):
        if not os.path.exists(target):
            continue
        cmd = [
            signtool,
            "sign",
            "/v",
            "/sha1",
            thumbprint,
            "/fd",
            "SHA256",
            "/tr",
            "http://timestamp.digicert.com",
            "/td",
            "SHA256",
            target,
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0:
            res = subprocess.run(
                [signtool, "sign", "/v", "/sha1", thumbprint, "/fd", "SHA256", target],
                capture_output=True,
                text=True,
            )
        if res.returncode != 0:
            raise RuntimeError(f"signtool failed on {target}:\n{res.stdout}\n{res.stderr}")


def _stage_payload(stage_dir: str, guest_script_name: str, test_sign_driver: bool) -> list[str]:
    staged = []
    # Stage known driver/test payload files cleanly into a flat C:\DucksTest directory.
    candidates = [
        (f"/{guest_script_name}", guest_script_name),
        ("/driver/ducks_vac/ducks_vac.sys", "ducks_vac.sys"),
        ("/staged/ducks_vac.inf", "ducks_vac.inf"),
        ("/driver/ducks_vac/ducks_vac.cat", "ducks_vac.cat"),
        ("/driver/ducks_vac/ducks_vac_e2e_probe.exe", "ducks_vac_e2e_probe.exe"),
        ("/tools/ducks_vac_installer/ducks-vac-installer.exe", "ducks-vac-installer.exe"),
    ]
    for suffix, dest_name in candidates:
        try:
            src = _find_runfile(suffix)
        except FileNotFoundError:
            if dest_name == guest_script_name:
                raise
            continue
        dst = os.path.join(stage_dir, dest_name)
        _copy_writable(src, dst)
        staged.append(dest_name)

    if test_sign_driver and "ducks_vac.sys" in staged:
        _test_sign_in_dir(stage_dir, "CN=Ducks Audio Test Driver Signing")
        if "ducks_vac_test.cer" not in staged:
            staged.append("ducks_vac_test.cer")

    return staged


def _ps(command: str, timeout: int = 300) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command],
        capture_output=True,
        text=True,
        timeout=timeout,
    )


def _ps_quote(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def _run_hyperv(args: argparse.Namespace, stage_dir: str) -> int:
    vm_name = os.environ.get("DUCKS_VM_NAME") or args.default_vm_name
    checkpoint = os.environ.get("DUCKS_VM_CHECKPOINT") or args.default_checkpoint
    guest_user = os.environ.get("DUCKS_VM_USER") or "Administrator"
    guest_pass = os.environ.get("DUCKS_VM_PASS", "")
    keep_on_fail = os.environ.get("DUCKS_VM_KEEP_ON_FAIL", "") == "1"
    undeclared_dir = os.environ.get("TEST_UNDECLARED_OUTPUTS_DIR", "")

    check = _ps(
        f"""
$ErrorActionPreference = 'Stop'
$svc = Get-Service vmms -ErrorAction SilentlyContinue
if (-not $svc -or $svc.Status -ne 'Running') {{
    Write-Output 'ERROR:HYPERV_MISSING'
    exit 10
}}
$vm = Get-VM -Name {_ps_quote(vm_name)} -ErrorAction SilentlyContinue
if (-not $vm) {{
    Write-Output 'ERROR:VM_MISSING'
    exit 11
}}
$snap = Get-VMSnapshot -VMName {_ps_quote(vm_name)} -Name {_ps_quote(checkpoint)} -ErrorAction SilentlyContinue
if (-not $snap) {{
    Write-Output 'ERROR:CHECKPOINT_MISSING'
    exit 12
}}
Write-Output 'OK'
"""
    )
    if check.returncode != 0:
        print(check.stdout.strip())
        if check.stderr:
            print(check.stderr.strip(), file=sys.stderr)
        print("\nOne-time Hyper-V setup (Windows 11 Pro, Administrator PowerShell):")
        print("  1. Enable-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V -All")
        print("  2. Reboot Windows once")
        print("  3. bazel run //driver/ducks_vac:setup_test_vm -- --iso <path-to-Win11.iso>")
        print(f"  4. Inside the VM: bcdedit /set testsigning on && reboot, then:")
        print(f"     Checkpoint-VM -Name {vm_name} -SnapshotName {checkpoint}")
        return check.returncode

    if not guest_pass:
        print(
            "ERROR: DUCKS_VM_PASS environment variable must be set for Hyper-V PowerShell Direct.",
            file=sys.stderr,
        )
        print(
            "Example:\n"
            f"  bazel test --test_output=streamed --test_env=DUCKS_VM_USER={guest_user} "
            "--test_env=DUCKS_VM_PASS=<password> //driver/ducks_vac:ducks_vac_vm_e2e_test",
            file=sys.stderr,
        )
        return 2

    test_passed = False
    try:
        print(f"[vm_test] Restoring VM '{vm_name}' to checkpoint '{checkpoint}'...")
        r = _ps(
            f"$ErrorActionPreference='Stop'; "
            f"Stop-VM -Name {_ps_quote(vm_name)} -TurnOff -Force -ErrorAction SilentlyContinue; "
            f"Restore-VMSnapshot -VMName {_ps_quote(vm_name)} -Name {_ps_quote(checkpoint)} -Confirm:$false; "
            f"Start-VM -Name {_ps_quote(vm_name)}"
        )
        if r.returncode != 0:
            print(r.stdout)
            print(r.stderr, file=sys.stderr)
            return r.returncode

        print("[vm_test] Waiting for PowerShell Direct readiness (up to 120s)...")
        deadline = time.time() + 120
        cred_block = (
            f"$sec = ConvertTo-SecureString {_ps_quote(guest_pass)} -AsPlainText -Force; "
            f"$cred = New-Object System.Management.Automation.PSCredential({_ps_quote(guest_user)}, $sec); "
        )
        ready = False
        while time.time() < deadline:
            probe = _ps(
                cred_block
                + f"Invoke-Command -VMName {_ps_quote(vm_name)} -Credential $cred -ScriptBlock {{ 'READY' }} -ErrorAction Stop",
                timeout=30,
            )
            if probe.returncode == 0 and "READY" in probe.stdout:
                ready = True
                break
            time.sleep(3)
        if not ready:
            print("ERROR: Timed out waiting for PowerShell Direct inside VM.", file=sys.stderr)
            return 13

        print(f"[vm_test] Copying staged files to C:\\DucksTest and executing {args.guest_script}...")
        run_script = f"""
$ErrorActionPreference = 'Stop'
{cred_block}
$sess = New-PSSession -VMName {_ps_quote(vm_name)} -Credential $cred
try {{
    Invoke-Command -Session $sess -ScriptBlock {{
        Remove-Item -Recurse -Force 'C:\\DucksTest' -ErrorAction SilentlyContinue
        New-Item -ItemType Directory -Force -Path 'C:\\DucksTest' | Out-Null
    }}
    Copy-Item -Path {_ps_quote(os.path.join(stage_dir, '*'))} -Destination 'C:\\DucksTest\\' -ToSession $sess -Force -Recurse
    $exitCode = Invoke-Command -Session $sess -ScriptBlock {{
        param($scriptName)
        Set-Location 'C:\\DucksTest'
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:\\DucksTest\\$scriptName"
        return $LASTEXITCODE
    }} -ArgumentList {_ps_quote(args.guest_script)}
    if ($exitCode -ne 0) {{
        exit $exitCode
    }}
}} catch {{
    Write-Error $_.Exception.Message
    try {{
        $bug = Invoke-Command -Session $sess -ScriptBlock {{
            Get-WinEvent -FilterHashtable @{{LogName='System'; Id=1001}} -MaxEvents 3 -ErrorAction SilentlyContinue |
                Select-Object TimeCreated, Message | Format-List | Out-String
        }} -ErrorAction SilentlyContinue
        if ($bug) {{ Write-Host "=== Guest BugCheck Events ===`n$bug" }}
        if ({_ps_quote(undeclared_dir)}) {{
            Copy-Item -FromSession $sess -Path 'C:\\Windows\\Minidump\\*.dmp' -Destination {_ps_quote(undeclared_dir)} -ErrorAction SilentlyContinue
        }}
    }} catch {{}}
    exit 1
}} finally {{
    Remove-PSSession $sess -ErrorAction SilentlyContinue
}}
"""
        res = _ps(run_script, timeout=600)
        if res.stdout:
            print(res.stdout)
        if res.stderr:
            print(res.stderr, file=sys.stderr)
        test_passed = (res.returncode == 0)
        return res.returncode
    finally:
        if test_passed or not keep_on_fail:
            print(f"[vm_test] Reverting VM '{vm_name}' to checkpoint '{checkpoint}'...")
            _ps(
                f"Stop-VM -Name {_ps_quote(vm_name)} -TurnOff -Force -ErrorAction SilentlyContinue; "
                f"Restore-VMSnapshot -VMName {_ps_quote(vm_name)} -Name {_ps_quote(checkpoint)} -Confirm:$false"
            )
        else:
            print(f"[vm_test] DUCKS_VM_KEEP_ON_FAIL=1: leaving VM '{vm_name}' running for debugging.")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--guest-script", required=True)
    parser.add_argument("--default-vm-name", default="DucksDriverTest")
    parser.add_argument("--default-checkpoint", default="CleanTestSign")
    parser.add_argument("--test-sign-driver", action="store_true")
    args = parser.parse_args()

    backend = os.environ.get("DUCKS_VM_BACKEND", "hyperv").strip().lower()
    with tempfile.TemporaryDirectory(prefix="ducks_vm_stage_") as stage_dir:
        staged_files = _stage_payload(stage_dir, os.path.basename(args.guest_script), args.test_sign_driver)
        if backend == "dryrun":
            summary = {
                "ok": True,
                "backend": "dryrun",
                "vmName": os.environ.get("DUCKS_VM_NAME") or args.default_vm_name,
                "checkpoint": os.environ.get("DUCKS_VM_CHECKPOINT") or args.default_checkpoint,
                "guestScript": os.path.basename(args.guest_script),
                "testSigned": bool(args.test_sign_driver and "ducks_vac_test.cer" in staged_files),
                "stagedFiles": staged_files,
            }
            print(json.dumps(summary))
            return 0
        if backend == "hyperv":
            return _run_hyperv(args, stage_dir)
        print(f"ERROR: Unsupported DUCKS_VM_BACKEND={backend!r} (expected 'hyperv' or 'dryrun').", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
