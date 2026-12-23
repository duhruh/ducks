load("@io_bazel_rules_go//go:def.bzl", "go_binary", "go_library")
package(
    default_visibility = ["//visibility:public"],
)


go_binary(
    name = "main",
    srcs = ["main.go"],
    deps = [
        "//backend/pkg:pkg",
        "//backend/pkg/auth:auth",
        "//backend/pkg/config:config",
        "//backend/pkg/db:db",
        "//backend/pkg/graph:graph",
        "//backend/pkg/server:server",
        "@com_github_jackc_pgx_v5//stdlib:go_default_library",
        "@com_github_sirupsen_logrus//:go_default_library",
    ],
)

# go_binary(
#     name = "cmd",
#     embed = [":cmd_lib"],
#     visibility = ["//visibility:public"],
# )
