"""Reusable Bazel macro for running end-to-end tests inside a local Windows Hyper-V VM."""

load("@rules_python//python:defs.bzl", "py_test")

def windows_vm_test(
        name,
        guest_script,
        data = [],
        default_vm_name = "DucksDriverTest",
        default_checkpoint = "CleanTestSign",
        test_sign_driver = False,
        timeout = "long",
        size = "enormous",
        tags = [],
        **kwargs):
    """Defines a Bazel test executed inside an isolated Windows Hyper-V VM via PowerShell Direct.

    Normal `bazel test //...` runs skip this target because it carries the `manual` tag.
    Invoke explicitly with:
      bazel test --test_output=streamed //<pkg>:<name>

    Configure via environment variables (--test_env=...):
      DUCKS_VM_BACKEND=hyperv|dryrun   (default: hyperv)
      DUCKS_VM_NAME=<vm-name>          (default: DucksDriverTest)
      DUCKS_VM_CHECKPOINT=<snapshot>   (default: CleanTestSign)
      DUCKS_VM_USER=<guest-user>       (default: Administrator)
      DUCKS_VM_PASS=<guest-password>   (required for Hyper-V PowerShell Direct)
      DUCKS_VM_KEEP_ON_FAIL=1          (optional: leave VM running for WinDbg inspection)
    """
    required_tags = ["manual", "local", "exclusive", "no-sandbox"]
    merged_tags = list(tags)
    for t in required_tags:
        if t not in merged_tags:
            merged_tags.append(t)

    all_data = list(data)
    if guest_script not in all_data:
        all_data.append(guest_script)

    args = [
        "--guest-script",
        guest_script,
        "--default-vm-name",
        default_vm_name,
        "--default-checkpoint",
        default_checkpoint,
    ]
    if test_sign_driver:
        args.append("--test-sign-driver")

    py_test(
        name = name,
        srcs = ["//bazel:vm_test_runner.py"],
        main = "//bazel:vm_test_runner.py",
        args = args,
        data = all_data,
        legacy_create_init = 0,
        size = size,
        timeout = timeout,
        tags = merged_tags,
        target_compatible_with = ["@platforms//os:windows"],
        **kwargs
    )
