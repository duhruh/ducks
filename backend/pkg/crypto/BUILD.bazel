load("@io_bazel_rules_go//go:def.bzl", "go_library", "go_test")

go_library(
    name = "crypto",
    srcs = ["salted_password.go"],
    importpath = "github.com/duhruh/ducks/backend/pkg/crypto",
    visibility = ["//visibility:public"],
    deps = ["@org_golang_x_crypto//bcrypt:go_default_library"],
)

go_test(
    name = "crypto_test",
    srcs = ["salted_password_test.go"],
    embed = [":crypto"],
)
