load("@io_bazel_rules_go//go:def.bzl", "go_binary")
load("@rules_cc//cc:defs.bzl", "cc_binary")

package(
    default_visibility = ["//visibility:public"],
)

go_binary(
    name = "go_driver",
    srcs = ["gopackagesdriver.go"],
)

cc_binary(
    name = "js_launcher",
    srcs = ["js_launcher.cc"],
    linkopts = ["Shell32.lib"],
    target_compatible_with = ["@platforms//os:windows"],
)