load("@rules_python//python:defs.bzl", "py_binary", "py_library", "py_test")
load("//bazel:terraform.bzl", "terraform_workspace")

py_library(
    name = "apply_email_templates_lib",
    srcs = ["scripts/apply_email_templates.py"],
    imports = ["scripts"],
)

py_binary(
    name = "apply_email_templates",
    srcs = ["scripts/apply_email_templates.py"],
    data = glob(["templates/*.html"]),
    main = "scripts/apply_email_templates.py",
    visibility = ["//visibility:public"],
)

py_test(
    name = "apply_email_templates_test",
    srcs = ["scripts/apply_email_templates_test.py"],
    data = glob(["templates/*.html"]),
    main = "scripts/apply_email_templates_test.py",
    deps = [":apply_email_templates_lib"],
)

terraform_workspace(
    name = "terraform",
    srcs = glob(["*.tf"]),
    rules_files = ["firestore.rules"] + glob(["templates/*.html"]),
    tools = {
        "DUCKS_APPLY_EMAIL_TEMPLATES_BIN": ":apply_email_templates",
    },
)
