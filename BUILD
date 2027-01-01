load("@io_bazel_rules_go//go:def.bzl", "go_path")
load("@npm//:defs.bzl", "npm_link_all_packages")
load("@bazel_skylib//rules:common_settings.bzl", "string_flag")

exports_files([
    "MODULE.bazel",
    "docs/docs.html",
    "docs/index.html",
    "docs/version.js",
])

npm_link_all_packages(name = "node_modules")

go_path(
    name = "gopath",
    deps = [
        "//audio/proto/v1/audio:audio_go_proto",
        "//backend/cmd:main",
        "//backend/proto/v1:auth_gateway_grpc",
        "//backend/proto/v1:graph_gateway_grpc",
    ],
)

string_flag(
    name = "node_arch",
    build_setting_default = "node",
)

config_setting(
    name = "electron",
    flag_values = {":node_arch": "electron"},
    visibility = ["//visibility:public"],
)

alias(
    name = "dev",
    actual = "//ui:stack_dev",
    visibility = ["//visibility:public"],
)
