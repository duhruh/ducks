load("@io_bazel_rules_go//go:def.bzl", "go_library", "go_test")

go_library(
    name = "pkg",
    srcs = [
        "ducks.go",
        "info.go",
    ],
    importpath = "github.com/duhruh/ducks/backend/pkg",
    visibility = ["//visibility:public"],
    deps = [
        "//backend/pkg/config:config",
        "@com_github_sirupsen_logrus//:go_default_library",
        ],
)

go_test(
    name = "pkg_test",
    srcs = ["info_test.go"],
    embed = [":pkg"],
    deps = ["@com_github_sirupsen_logrus//:go_default_library"],
)
