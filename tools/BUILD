load("@aspect_rules_js//js:defs.bzl", "js_test")
load("@io_bazel_rules_go//go:def.bzl", "go_binary")
load("@rules_cc//cc:defs.bzl", "cc_binary")
load("//bazel:rules.bzl", "native_js_binary")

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

native_js_binary(
    name = "bump_version",
    entry_point = "bump-version.mjs",
    visibility = ["//visibility:public"],
)

js_test(
    name = "version_sync_test",
    args = ["--check"],
    data = [
        "//:MODULE.bazel",
        "//:docs/docs.html",
        "//:docs/index.html",
        "//:docs/version.js",
        "//audio/ducks:duck_juce.cc",
        "//ui:package_json",
    ],
    entry_point = "bump-version.mjs",
    no_copy_to_bin = [
        "//:MODULE.bazel",
        "//:docs/docs.html",
        "//:docs/index.html",
        "//:docs/version.js",
        "//audio/ducks:duck_juce.cc",
        "//ui:package_json",
    ],
)
