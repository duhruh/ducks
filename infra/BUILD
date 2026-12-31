load("//bazel:terraform.bzl", "terraform_workspace")

terraform_workspace(
    name = "terraform",
    srcs = glob(["*.tf"]),
    rules_files = ["firestore.rules"] + glob([
        "templates/*.html",
        "scripts/*.py",
    ]),
)
