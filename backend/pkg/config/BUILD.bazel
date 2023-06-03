load("@io_bazel_rules_go//go:def.bzl", "go_library", "go_test")

go_library(
    name = "config",
    srcs = ["config.go"],
    importpath = "github.com/duhruh/ducks/backend/pkg/config",
    visibility = ["//visibility:public"],
    deps = [
        "@com_github_burntsushi_toml//:go_default_library",
        "@com_github_sirupsen_logrus//:go_default_library",
    ],
)

go_test(
    name = "config_test",
    srcs = ["config_test.go"],
    embed = [":config"],
    deps = [
        "@io_bazel_rules_go//go/tools/bazel",
        "@com_github_sirupsen_logrus//:go_default_library",
        ],
    data = [
        "//backend/test:test_data",
    ],
)
