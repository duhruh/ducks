"""Cross-platform Bazel runner for pinned Terraform CLI commands."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile


def _find_terraform_bin(rlocation_path: str) -> str:
    candidates = [
        os.path.join(os.getcwd(), rlocation_path),
        os.path.join(os.environ.get("RUNFILES_DIR", ""), rlocation_path),
    ]
    # On Windows, Bazel runfiles may be indexed in RUNFILES_MANIFEST_FILE.
    manifest_path = os.environ.get("RUNFILES_MANIFEST_FILE", "")
    if manifest_path and os.path.isfile(manifest_path):
        norm_target = rlocation_path.replace("\\", "/")
        with open(manifest_path, "r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                key, _, value = line.partition(" ")
                if key == norm_target or key.endswith("/" + norm_target):
                    candidates.insert(0, value)
                    break

    for path in candidates:
        if path and os.path.isfile(path):
            return os.path.abspath(path)

    raise FileNotFoundError(
        f"Unable to locate Terraform binary at rlocation {rlocation_path!r} "
        f"(cwd={os.getcwd()!r})"
    )


def _run(cmd: list[str], cwd: str) -> int:
    env = os.environ.copy()
    env.setdefault("TERRAFORM_PYTHON", sys.executable)
    result = subprocess.run(cmd, cwd=cwd, env=env, check=False)
    return result.returncode


def _split_init_and_cmd_args(extra_args: list[str]) -> tuple[list[str], list[str]]:
    init_args: list[str] = []
    cmd_args: list[str] = []
    for arg in extra_args:
        if arg.startswith("-backend-config") or arg == "-reconfigure" or arg == "-migrate-state":
            init_args.append(arg)
        else:
            cmd_args.append(arg)
    return init_args, cmd_args


def _workspace_infra_dir(infra_rel_dir: str) -> str:
    ws_dir = os.environ.get("BUILD_WORKSPACE_DIRECTORY")
    if ws_dir:
        return os.path.join(ws_dir, infra_rel_dir)
    return os.path.abspath(infra_rel_dir)


def main() -> int:
    if len(sys.argv) < 4:
        print(
            "Usage: terraform_runner.py <mode> <tf_rlocation> <infra_dir> [args...]",
            file=sys.stderr,
        )
        return 2

    mode = sys.argv[1]
    tf_rlocation = sys.argv[2]
    infra_rel_dir = sys.argv[3]
    extra_args = sys.argv[4:]

    tf_bin = _find_terraform_bin(tf_rlocation)

    if mode == "fmt_test":
        # Copy .tf files into a temp dir so the test runs hermetically without
        # mutating the workspace or failing on read-only sandbox directories.
        with tempfile.TemporaryDirectory() as tmpdir:
            copied = 0
            for src in extra_args:
                if os.path.isfile(src):
                    shutil.copy2(src, os.path.join(tmpdir, os.path.basename(src)))
                    copied += 1
            if copied == 0:
                print("No Terraform files provided to fmt_test", file=sys.stderr)
                return 1
            return _run([tf_bin, "fmt", "-check", "-recursive", "-diff", tmpdir], cwd=tmpdir)

    infra_dir = _workspace_infra_dir(infra_rel_dir)

    if mode == "fmt":
        return _run([tf_bin, "fmt", "-recursive", *extra_args], cwd=infra_dir)

    if mode == "validate":
        rc = _run([tf_bin, "init", "-backend=false", "-input=false"], cwd=infra_dir)
        if rc != 0:
            return rc
        return _run([tf_bin, "validate", *extra_args], cwd=infra_dir)

    if mode in ("plan", "apply"):
        init_args, cmd_args = _split_init_and_cmd_args(extra_args)
        bucket = os.environ.get("TF_BACKEND_BUCKET", "").strip()
        if bucket and not any(a.startswith("-backend-config=bucket=") for a in init_args):
            init_args.append(f"-backend-config=bucket={bucket}")
        prefix = os.environ.get("TF_BACKEND_PREFIX", "").strip()
        if prefix and not any(a.startswith("-backend-config=prefix=") for a in init_args):
            init_args.append(f"-backend-config=prefix={prefix}")

        rc = _run([tf_bin, "init", "-input=false", *init_args], cwd=infra_dir)
        if rc != 0:
            return rc
        return _run([tf_bin, mode, *cmd_args], cwd=infra_dir)

    if mode == "raw":
        return _run([tf_bin, *extra_args], cwd=infra_dir)

    print(f"Unknown terraform_runner mode: {mode!r}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
