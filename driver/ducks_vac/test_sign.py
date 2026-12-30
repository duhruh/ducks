"""Self-sign built ducks_vac.sys and ducks_vac.cat for local/VM Test Signing.

Creates/reuses a certificate in Cert:\\CurrentUser\\My only — never modifies
bcdedit, Secure Boot, or LocalMachine certificate stores.
"""

import argparse
import os
import shutil
import stat
import subprocess
import sys


def _find_runfile(suffix: str) -> str:
    runfiles_dir = os.environ.get("RUNFILES_DIR") or os.environ.get("TEST_SRCDIR") or ""
    if not runfiles_dir:
        exe_dir = os.path.dirname(os.path.abspath(sys.argv[0]))
        candidate = exe_dir + ".runfiles"
        if os.path.isdir(candidate):
            runfiles_dir = candidate
    for base, _, files in os.walk(runfiles_dir):
        for name in files:
            full = os.path.join(base, name)
            if full.replace("\\", "/").endswith(suffix):
                return full
    raise FileNotFoundError(f"Runfile ending with {suffix!r} not found under {runfiles_dir!r}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--out",
        default="",
        help="Output directory for test-signed artifacts (defaults to <workspace>/bazel-bin/driver/ducks_vac/test-signed).",
    )
    parser.add_argument("--subject", default="CN=Ducks Audio Test Driver Signing")
    args = parser.parse_args()

    out_dir = args.out
    if not out_dir:
        ws = os.environ.get("BUILD_WORKSPACE_DIRECTORY") or os.getcwd()
        out_dir = os.path.join(ws, "bazel-bin", "driver", "ducks_vac", "test-signed")
    elif not os.path.isabs(out_dir):
        ws = os.environ.get("BUILD_WORKSPACE_DIRECTORY") or os.getcwd()
        out_dir = os.path.join(ws, out_dir)

    signtool = _find_runfile("/signtool.exe")
    sys_src = _find_runfile("/driver/ducks_vac/ducks_vac.sys")
    inf_src = _find_runfile("/staged/ducks_vac.inf")
    cat_src = _find_runfile("/driver/ducks_vac/ducks_vac.cat")

    out_dir = os.path.normpath(out_dir)
    os.makedirs(out_dir, exist_ok=True)
    sys_dst = os.path.join(out_dir, "ducks_vac.sys")
    inf_dst = os.path.join(out_dir, "ducks_vac.inf")
    cat_dst = os.path.join(out_dir, "ducks_vac.cat")
    cer_dst = os.path.join(out_dir, "ducks_vac_test.cer")

    for src, dst in ((sys_src, sys_dst), (inf_src, inf_dst), (cat_src, cat_dst)):
        if os.path.exists(dst):
            os.chmod(dst, stat.S_IWRITE | stat.S_IREAD)
        shutil.copy2(src, dst)
        os.chmod(dst, stat.S_IWRITE | stat.S_IREAD)

    # Create or reuse user-store test certificate and export public .cer.
    ps_script = f"""
$ErrorActionPreference = 'Stop'
$subject = '{args.subject.replace("'", "''")}'
$cert = Get-ChildItem -Path 'Cert:\\CurrentUser\\My' -CodeSigningCert -ErrorAction SilentlyContinue |
    Where-Object {{ $_.Subject -eq $subject -and $_.NotAfter -gt (Get-Date) }} |
    Select-Object -First 1
if (-not $cert) {{
    $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject $subject -CertStoreLocation 'Cert:\\CurrentUser\\My' -HashAlgorithm SHA256 -NotAfter (Get-Date).AddYears(2)
}}
Export-Certificate -Cert $cert -FilePath '{cer_dst.replace("'", "''")}' -Force | Out-Null
Write-Output $cert.Thumbprint
"""
    thumb_proc = subprocess.run(
        ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_script],
        capture_output=True,
        text=True,
    )
    if thumb_proc.returncode != 0:
        print(thumb_proc.stdout)
        print(thumb_proc.stderr, file=sys.stderr)
        return thumb_proc.returncode
    thumbprint = thumb_proc.stdout.strip().splitlines()[-1].strip()

    for target in (sys_dst, cat_dst):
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
            # Retry without timestamp if offline.
            res = subprocess.run(
                [signtool, "sign", "/v", "/sha1", thumbprint, "/fd", "SHA256", target],
                capture_output=True,
                text=True,
            )
        if res.stdout:
            print(res.stdout)
        if res.stderr:
            print(res.stderr, file=sys.stderr)
        if res.returncode != 0:
            return res.returncode

    print(f"Test-signed artifacts written to: {out_dir}")
    print("Host bcdedit / Secure Boot / LocalMachine certificate stores were NOT modified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
