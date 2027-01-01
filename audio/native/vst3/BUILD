load("@bazel_skylib//rules:copy_file.bzl", "copy_file")
load("@rules_cc//cc:defs.bzl", "cc_binary", "cc_library", "cc_test")

package(
    default_visibility = ["//visibility:public"],
)

cc_library(
    name = "vst3_state",
    srcs = ["vst3_state.cc"],
    hdrs = ["vst3_state.h"],
    deps = [
        "//audio/native:core_headers",
    ],
)

cc_test(
    name = "vst3_state_test",
    srcs = ["vst3_state_test.cc"],
    deps = [
        ":vst3_state",
        "//audio/native:core_headers",
        "@googletest//:gtest_main",
    ],
)

cc_library(
    name = "vst3_scanner",
    srcs = ["vst3_scanner.cc"],
    hdrs = ["vst3_scanner.h"],
    deps = [
        "//audio/native:core_headers",
        "@spdlog",
        "@vst3_pluginterfaces//:pluginterfaces",
        "@vst3_public_sdk//:hosting",
    ],
)

cc_library(
    name = "vst3_host",
    srcs = ["vst3_host.cc"],
    hdrs = ["vst3_host.h"],
    deps = [
        ":vst3_state",
        "//audio/native:core_headers",
        "@spdlog",
        "@vst3_pluginterfaces//:pluginterfaces",
        "@vst3_public_sdk//:hosting",
    ],
)

cc_library(
    name = "plugin_registry",
    srcs = ["plugin_registry.cc"],
    hdrs = ["plugin_registry.h"],
    deps = [
        ":vst3_host",
        ":vst3_scanner",
        "//audio/native:config",
        "//audio/native:core_headers",
        "//audio/native/builtin",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@spdlog",
    ],
)

cc_library(
    name = "plugin_window",
    srcs = ["plugin_window.cc"],
    hdrs = ["plugin_window.h"],
    linkopts = select({
        "@platforms//os:windows": [
            "-DEFAULTLIB:gdi32.lib",
            "-DEFAULTLIB:user32.lib",
        ],
        "//conditions:default": [],
    }),
    deps = [
        "//audio/native:core_headers",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@spdlog",
        "@vst3_pluginterfaces//:pluginterfaces",
        "@vst3_public_sdk//:hosting",
    ],
)

cc_binary(
    name = "test_gain_dll",
    srcs = ["test_vst3_plugin.cc"],
    linkshared = True,
    linkopts = select({
        "@platforms//os:windows": [
            "-INCLUDE:InitDll",
            "-INCLUDE:ExitDll",
            "-EXPORT:GetPluginFactory",
            "-EXPORT:InitDll",
            "-EXPORT:ExitDll",
            "-DEFAULTLIB:ole32.lib",
            "-DEFAULTLIB:user32.lib",
        ],
        "//conditions:default": [],
    }),
    deps = [
        "@vst3_base//:base",
        "@vst3_pluginterfaces//:pluginterfaces",
        "@vst3_public_sdk//:plugin_sdk",
    ],
)

copy_file(
    name = "test_gain_vst3",
    src = ":test_gain_dll",
    out = "test_gain.vst3",
    is_executable = True,
)

cc_test(
    name = "vst3_host_test",
    srcs = ["vst3_host_test.cc"],
    data = [
        ":test_gain_dll",
        ":test_gain_vst3",
    ],
    env = {
        "TEST_VST3_PATH": "$(rootpath :test_gain_vst3)",
        "TEST_VST3_DLL_PATH": "$(rootpath :test_gain_dll)",
    },
    deps = [
        ":plugin_registry",
        ":vst3_host",
        ":vst3_scanner",
        "//audio/native:core_headers",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@googletest//:gtest_main",
    ],
)
