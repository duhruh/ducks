"""Generate ducks_vac.cat using WDK Inf2Cat.exe inside a clean temp directory."""

import argparse
import os
import shutil
import subprocess
import tempfile


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--inf2cat", required=True)
    parser.add_argument("--sys", dest="sys_path", required=True)
    parser.add_argument("--inf", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--os-target", default="10_VB_X64")
    args = parser.parse_args()

    with tempfile.TemporaryDirectory(prefix="ducks_vac_cat_") as tmp:
        shutil.copy2(args.sys_path, os.path.join(tmp, "ducks_vac.sys"))
        shutil.copy2(args.inf, os.path.join(tmp, "ducks_vac.inf"))
        cmd = [
            os.path.abspath(args.inf2cat),
            f"/driver:{tmp}",
            f"/os:{args.os_target}",
            "/uselocaltime",
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True)
        if proc.stdout:
            print(proc.stdout)
        if proc.stderr:
            print(proc.stderr)
        if proc.returncode != 0:
            return proc.returncode

        cat_src = os.path.join(tmp, "ducks_vac.cat")
        if not os.path.exists(cat_src):
            raise FileNotFoundError(f"Inf2Cat succeeded but {cat_src} was not created.")
        os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
        shutil.copy2(cat_src, args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
