"""Package unsigned ducks_vac.sys, ducks_vac.inf, and ducks_vac.pdb into a Partner Center CAB."""

import argparse
import os
import shutil
import subprocess
import tempfile


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ddf", required=True)
    parser.add_argument("--sys", dest="sys_path", required=True)
    parser.add_argument("--inf", required=True)
    parser.add_argument("--pdb", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    ddf_abs = os.path.abspath(args.ddf)
    out_abs = os.path.abspath(args.out)

    with tempfile.TemporaryDirectory(prefix="ducks_vac_cab_") as tmp:
        shutil.copy2(args.sys_path, os.path.join(tmp, "ducks_vac.sys"))
        shutil.copy2(args.inf, os.path.join(tmp, "ducks_vac.inf"))
        shutil.copy2(args.pdb, os.path.join(tmp, "ducks_vac.pdb"))
        proc = subprocess.run(["makecab.exe", "/f", ddf_abs], cwd=tmp, capture_output=True, text=True)
        if proc.stdout:
            print(proc.stdout)
        if proc.stderr:
            print(proc.stderr)
        if proc.returncode != 0:
            return proc.returncode

        cab_src = os.path.join(tmp, "ducks_vac_submission.cab")
        if not os.path.exists(cab_src):
            raise FileNotFoundError(f"makecab succeeded but {cab_src} was not created.")
        os.makedirs(os.path.dirname(out_abs), exist_ok=True)
        shutil.copy2(cab_src, out_abs)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
