load("@rules_cc//cc:defs.bzl", "cc_binary", "cc_library", "cc_test")

package(
    default_visibility = ["//visibility:public"],
)

exports_files(["duck_juce.cc"])

cc_binary(
    name = "main",
    srcs = ["main.cc"],
    deps = [
        ":duck_juce",
        "@juce//:events",
    ],
)

cc_library(
    name = "config",
    srcs = ["config.cc"],
    hdrs = ["config.h"],
    deps = [
        "@toml11",
    ],
)

cc_library(
    name = "device_controller",
    srcs = ["device_controller.cc"],
    hdrs = ["device_controller.h"],
    deps = [
        "@juce//:audio_devices",
        "@juce//:core",
        "@spdlog",
    ],
)

cc_library(
    name = "plugin_registry",
    srcs = ["plugin_registry.cc"],
    hdrs = ["plugin_registry.h"],
    deps = [
        ":config",
        "//audio/ducks/builtin",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@juce//:audio_processors",
        "@juce//:core",
        "@spdlog",
    ],
)

cc_library(
    name = "mic_check",
    srcs = ["mic_check.cc"],
    hdrs = ["mic_check.h"],
    deps = [
        "@juce//:audio_basics",
        "@juce//:audio_processors",
        "@juce//:core",
    ],
)

cc_library(
    name = "graph_builder",
    srcs = ["graph_builder.cc"],
    hdrs = ["graph_builder.h"],
    deps = [
        ":gain_processor",
        ":mic_check",
        ":plugin_registry",
        ":spectrum_analyser_processor",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@juce//:audio_processors",
        "@juce//:core",
        "@spdlog",
    ],
)

cc_library(
    name = "gain_processor",
    srcs = ["gain_processor.cc"],
    hdrs = ["gain_processor.h"],
    deps = [
        "@juce//:audio_processors",
    ],
)

cc_library(
    name = "grpc_audio_streamable",
    hdrs = ["grpc_audio_streamable.h"],
    deps = [
        ":grpc_audio_streamer",
    ],
)

cc_library(
    name = "grpc_audio_streamer",
    hdrs = ["grpc_audio_streamer.h"],
)

cc_library(
    name = "grpc_spectrum_analyser_streamer",
    srcs = ["grpc_spectrum_analyser_streamer.cc"],
    hdrs = ["grpc_spectrum_analyser_streamer.h"],
    deps = [
        ":grpc_audio_streamer",
        ":spectrum_analyser_slicer",
        "//audio/proto/v1/audio:audio_cc_grpc",
        "@com_github_grpc_grpc//:grpc++",
    ],
)

cc_library(
    name = "grpc_thread",
    srcs = ["grpc_thread.cc"],
    hdrs = ["grpc_thread.h"],
    deps = [
        ":config",
        ":ducks",
        ":ducks_server",
        "@com_github_grpc_grpc//:grpc++",
        "@com_github_grpc_grpc//:grpc++_reflection",
        "@juce//:core",
        "@juce//:events",
        "@spdlog",
    ],
)

cc_library(
    name = "plugin_window",
    srcs = ["plugin_window.cc"],
    hdrs = ["plugin_window.h"],
    deps = [
        "//audio/proto/v1/audio:audio_cc_proto",
        "@juce//:audio_processors",
        "@juce//:core",
        "@juce//:gui_basics",
    ],
)

cc_library(
    name = "spectrum_analyser_processor",
    srcs = ["spectrum_analyser_processor.cc"],
    hdrs = ["spectrum_analyser_processor.h"],
    deps = [
        ":spectrum_analyser_slicer",
        "@juce//:audio_processors",
    ],
)

cc_library(
    name = "spectrum_analyser_slicer",
    srcs = ["spectrum_analyser_slicer.cc"],
    hdrs = ["spectrum_analyser_slicer.h"],
    deps = [
        ":grpc_audio_streamable",
        ":grpc_audio_streamer",
        "@juce//:core",
        "@juce//:dsp",
    ],
)

cc_library(
    name = "duck_juce",
    srcs = ["duck_juce.cc"],
    hdrs = ["duck_juce.h"],
    deps = [
        ":config",
        ":ducks",
        ":ducks_server",
        ":grpc_thread",
        ":plugin_registry",
        "@com_github_grpc_grpc//:grpc++",
        "@com_github_grpc_grpc//:grpc++_reflection",
        "@juce//:core",
        "@juce//:events",
        "@juce//:gui_basics",
        "@spdlog",
    ],
)

cc_library(
    name = "ducks_server",
    srcs = ["ducks_server.cc"],
    hdrs = ["ducks_server.h"],
    deps = [
        ":config",
        ":ducks",
        ":grpc_spectrum_analyser_streamer",
        ":plugin_window",
        "//audio/proto/v1/audio:audio_cc_grpc",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@com_github_grpc_grpc//:grpc++",
        "@juce//:audio_processors",
        "@spdlog",
    ],
)

cc_library(
    name = "ducks",
    srcs = ["ducks.cc"],
    hdrs = ["ducks.h"],
    deps = [
        ":config",
        ":device_controller",
        ":graph_builder",
        ":mic_check",
        ":plugin_registry",
        ":plugin_window",
        ":spectrum_analyser_processor",
        ":spectrum_analyser_slicer",
        "//audio/ducks/builtin",
        "//audio/ducks/mixer:app_audio_router",
        "//audio/ducks/mixer:mixer_engine",
        "//audio/ducks/mixer:virtual_driver_bridge",
        "//audio/ducks/mixer:wasapi_app_capture",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@com_google_protobuf//:protobuf",
        "@juce//:audio_devices",
        "@juce//:audio_processors",
        "@juce//:audio_utils",
        "@juce//:core",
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
    name = "spectrum_analyser_slicer_test",
    srcs = ["spectrum_analyser_slicer_test.cc"],
    deps = [
        ":grpc_audio_streamer",
        ":spectrum_analyser_slicer",
        "@googletest//:gtest_main",
    ],
)

cc_test(
    name = "graph_builder_test",
    srcs = ["graph_builder_test.cc"],
    deps = [
        ":graph_builder",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@googletest//:gtest_main",
    ],
)

cc_test(
    name = "plugin_registry_test",
    srcs = ["plugin_registry_test.cc"],
    deps = [
        ":config",
        ":plugin_registry",
        "@googletest//:gtest_main",
    ],
)

cc_test(
    name = "ducks_graph_test",
    srcs = ["ducks_graph_test.cc"],
    deps = [
        ":ducks",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@googletest//:gtest_main",
    ],
)

cc_test(
    name = "mic_check_test",
    srcs = ["mic_check_test.cc"],
    deps = [
        ":mic_check",
        "@googletest//:gtest_main",
        "@juce//:audio_basics",
    ],
)
