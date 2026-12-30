"""Bazel test running Microsoft InfVerif /w against the stamped ducks_vac.inf."""

import os
import subprocess
import sys


def _find_runfile(suffix: str) -> str:
    root = os.environ.get("TEST_SRCDIR", "")
    for base, _, files in os.walk(root):
        for name in files:
            full = os.path.join(base, name)
            norm = full.replace("\\", "/")
            if norm.endswith(suffix):
                return full
    raise FileNotFoundError(f"Runfile ending with {suffix!r} not found under {root!r}")


def main() -> int:
    infverif = _find_runfile("/infverif.exe")
    inf_path = _find_runfile("/staged/ducks_vac.inf")
    proc = subprocess.run([infverif, "/w", inf_path], capture_output=True, text=True)
    if proc.stdout:
        print(proc.stdout)
    if proc.stderr:
        print(proc.stderr, file=sys.stderr)
    return proc.returncode


if __name__ == "__main__":
    raise SystemExit(main())
