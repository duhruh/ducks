"""Cross-platform Bazel macros for Terraform formatting, validation, and runs."""

load("@rules_python//python:defs.bzl", "py_binary", "py_test")

def _terraform_data():
    return select({
        "@platforms//os:windows": ["@terraform_windows_amd64//:binary"],
        "@platforms//os:linux": ["@terraform_linux_amd64//:binary"],
    })

def _tool_args(tools):
    out = []
    for env_name, label in tools.items():
        out.extend(["--tool", env_name + "=$(rlocationpath " + label + ")"])
    return out

def terraform_workspace(name, srcs, rules_files = [], tools = {}, dir = None):
    """Defines fmt_test, fmt, validate, plan, apply, and raw terraform targets.

    Args:
        name: Target name for raw terraform passthrough.
        srcs: List of .tf source labels.
        rules_files: Additional non-.tf files read by Terraform (e.g. firestore.rules, templates).
        tools: Dict mapping ENV_VAR_NAME -> Bazel executable target label injected
            into Terraform's environment so local-exec calls Bazel-built binaries.
        dir: Workspace-relative directory containing the Terraform config.
    """
    infra_dir = dir or native.package_name()
    tf_bin = _terraform_data()
    src_args = ["$(rootpath " + s + ")" for s in srcs]
    tool_cli_args = _tool_args(tools)
    tool_targets = list(tools.values())

    py_test(
        name = "fmt_test",
        srcs = ["//bazel:terraform_runner.py"],
        main = "//bazel:terraform_runner.py",
        args = select({
            "@platforms//os:windows": [
                "fmt_test",
                "$(rlocationpath @terraform_windows_amd64//:binary)",
                infra_dir,
            ] + src_args,
            "@platforms//os:linux": [
                "fmt_test",
                "$(rlocationpath @terraform_linux_amd64//:binary)",
                infra_dir,
            ] + src_args,
        }),
        data = srcs + tf_bin,
    )

    for mode, target_name in [
        ("fmt", "fmt"),
        ("validate", "validate"),
        ("plan", "plan"),
        ("apply", "apply"),
        ("raw", name),
    ]:
        py_binary(
            name = target_name,
            srcs = ["//bazel:terraform_runner.py"],
            main = "//bazel:terraform_runner.py",
            args = select({
                "@platforms//os:windows": tool_cli_args + [
                    mode,
                    "$(rlocationpath @terraform_windows_amd64//:binary)",
                    infra_dir,
                ],
                "@platforms//os:linux": tool_cli_args + [
                    mode,
                    "$(rlocationpath @terraform_linux_amd64//:binary)",
                    infra_dir,
                ],
            }),
            data = srcs + rules_files + tool_targets + tf_bin,
            tags = ["manual"],
        )
