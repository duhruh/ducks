load("@rules_cc//cc:defs.bzl", "cc_binary", "cc_library", "cc_test")

package(
    default_visibility = ["//visibility:public"],
)

exports_files(["main.cc"])

cc_library(
    name = "config",
    srcs = ["config.cc"],
    hdrs = ["config.h"],
    deps = [
        "@toml11",
    ],
)

cc_library(
    name = "grpc_spectrum_analyser_streamer",
    srcs = ["grpc_spectrum_analyser_streamer.cc"],
    hdrs = ["grpc_spectrum_analyser_streamer.h"],
    deps = [
        "//audio/engine:audio_streamer",
        "//audio/engine:spectrum_analyser_slicer",
        "//audio/proto/v1/audio:audio_cc_grpc",
        "@com_github_grpc_grpc//:grpc++",
    ],
)

cc_library(
    name = "graph_builder",
    srcs = ["graph_builder.cc"],
    hdrs = ["graph_builder.h"],
    deps = [
        "//audio/engine:audio_graph",
        "//audio/engine:core_headers",
        "//audio/engine:gain_processor",
        "//audio/engine:mic_check",
        "//audio/engine:spectrum_analyser_processor",
        "//audio/engine:spectrum_analyser_slicer",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@spdlog",
    ],
)

cc_library(
    name = "plugin_registry",
    srcs = ["plugin_registry.cc"],
    hdrs = ["plugin_registry.h"],
    deps = [
        ":config",
        "//audio/engine:core_headers",
        "//audio/engine/builtin",
        "//audio/engine/vst3:vst3_host",
        "//audio/engine/vst3:vst3_scanner",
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
        "//audio/engine:core_headers",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@spdlog",
        "@vst3_pluginterfaces//:pluginterfaces",
        "@vst3_public_sdk//:hosting",
    ],
)

cc_library(
    name = "mixer_engine",
    srcs = ["mixer_engine.cc"],
    hdrs = ["mixer_engine.h"],
    linkopts = select({
        "@platforms//os:windows": [
            "avrt.lib",
            "winmm.lib",
        ],
        "//conditions:default": [],
    }),
    deps = [
        "//audio/engine:core_headers",
        "//audio/engine/mixer:app_audio_router",
        "//audio/engine/mixer:device_endpoint",
        "//audio/engine/mixer:soundboard_player",
        "//audio/engine/mixer:stereo_ring_buffer",
        "//audio/engine/mixer:virtual_driver_bridge",
        "//audio/engine/mixer:wasapi_app_capture",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@spdlog",
    ],
)

cc_library(
    name = "engine",
    srcs = ["engine.cc"],
    hdrs = ["engine.h"],
    deps = [
        ":config",
        ":graph_builder",
        ":mixer_engine",
        ":plugin_registry",
        ":plugin_window",
        "//audio/engine:audio_graph",
        "//audio/engine:core_headers",
        "//audio/engine:device_controller",
        "//audio/engine:message_loop",
        "//audio/engine:mic_check",
        "//audio/engine:spectrum_analyser_processor",
        "//audio/engine:spectrum_analyser_slicer",
        "//audio/engine/builtin",
        "//audio/engine/mixer:app_audio_router",
        "//audio/engine/mixer:virtual_driver_bridge",
        "//audio/engine/mixer:wasapi_app_capture",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@spdlog",
    ],
)

cc_library(
    name = "grpc_server",
    srcs = ["grpc_server.cc"],
    hdrs = ["grpc_server.h"],
    deps = [
        ":config",
        ":engine",
        ":grpc_spectrum_analyser_streamer",
        "//audio/proto/v1/audio:audio_cc_grpc",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@com_github_grpc_grpc//:grpc++",
        "@com_github_grpc_grpc//:grpc++_reflection",
        "@spdlog",
    ],
)

cc_binary(
    name = "main",
    srcs = ["main.cc"],
    deps = [
        ":config",
        ":engine",
        ":grpc_server",
        ":plugin_registry",
        "//audio/engine:message_loop",
        "@spdlog",
    ],
)

cc_test(
    name = "config_test",
    srcs = ["config_test.cc"],
    deps = [
        ":config",
        "@googletest//:gtest_main",
    ],
)

cc_test(
    name = "audio_graph_test",
    srcs = ["audio_graph_test.cc"],
    deps = [
        ":graph_builder",
        "//audio/engine:audio_graph",
        "//audio/engine:gain_processor",
        "//audio/engine:mic_check",
        "//audio/engine:spectrum_analyser_processor",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@googletest//:gtest_main",
    ],
)

cc_test(
    name = "mixer_engine_test",
    srcs = ["mixer_engine_test.cc"],
    deps = [
        ":mixer_engine",
        "//audio/engine:core_headers",
        "//audio/engine/mixer:app_audio_router",
        "//audio/engine/mixer:soundboard_player",
        "//audio/engine/mixer:stereo_ring_buffer",
        "//audio/engine/mixer:virtual_driver_bridge",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@googletest//:gtest_main",
    ],
)

cc_test(
    name = "engine_test",
    srcs = ["engine_test.cc"],
    deps = [
        ":engine",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@googletest//:gtest_main",
    ],
)

cc_test(
    name = "vst3_host_test",
    srcs = ["vst3_host_test.cc"],
    data = [
        "//audio/engine/vst3:test_gain_dll",
        "//audio/engine/vst3:test_gain_vst3",
    ],
    env = {
        "TEST_VST3_PATH": "$(rootpath //audio/engine/vst3:test_gain_vst3)",
        "TEST_VST3_DLL_PATH": "$(rootpath //audio/engine/vst3:test_gain_dll)",
    },
    deps = [
        ":plugin_registry",
        "//audio/engine:core_headers",
        "//audio/engine/vst3:vst3_host",
        "//audio/engine/vst3:vst3_scanner",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@googletest//:gtest_main",
    ],
)
