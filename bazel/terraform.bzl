"""Cross-platform Bazel macros for Terraform formatting, validation, and runs."""

load("@rules_python//python:defs.bzl", "py_binary", "py_test")

def _terraform_data():
    return select({
        "@platforms//os:windows": ["@terraform_windows_amd64//:binary"],
        "@platforms//os:linux": ["@terraform_linux_amd64//:binary"],
    })

def terraform_workspace(name, srcs, rules_files = [], dir = None):
    """Defines fmt_test, fmt, validate, plan, apply, and raw terraform targets."""
    infra_dir = dir or native.package_name()
    tf_bin = _terraform_data()
    src_args = ["$(rootpath " + s + ")" for s in srcs]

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
                "@platforms//os:windows": [
                    mode,
                    "$(rlocationpath @terraform_windows_amd64//:binary)",
                    infra_dir,
                ],
                "@platforms//os:linux": [
                    mode,
                    "$(rlocationpath @terraform_linux_amd64//:binary)",
                    infra_dir,
                ],
            }),
            data = srcs + rules_files + tf_bin,
            tags = ["manual"],
        )
