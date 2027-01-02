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
    name = "grpc_audio_streamer",
    hdrs = ["grpc_audio_streamer.h"],
)

cc_library(
    name = "grpc_audio_streamable",
    hdrs = ["grpc_audio_streamable.h"],
    deps = [
        ":grpc_audio_streamer",
    ],
)

cc_library(
    name = "core_headers",
    hdrs = [
        "base64.h",
        "processor.h",
        "types.h",
    ],
)

cc_library(
    name = "spsc_ring_buffer",
    hdrs = ["spsc_ring_buffer.h"],
)

cc_library(
    name = "portaudio_runtime",
    hdrs = ["portaudio_runtime.h"],
    deps = [
        "@portaudio//:portaudio",
    ],
)

cc_library(
    name = "message_loop",
    srcs = ["message_loop.cc"],
    hdrs = ["message_loop.h"],
    linkopts = select({
        "@platforms//os:windows": [
            "-DEFAULTLIB:ole32.lib",
            "-DEFAULTLIB:user32.lib",
        ],
        "//conditions:default": [],
    }),
)

cc_library(
    name = "gain_processor",
    srcs = ["gain_processor.cc"],
    hdrs = ["gain_processor.h"],
    deps = [
        ":core_headers",
    ],
)

cc_library(
    name = "spectrum_analyser_slicer",
    srcs = ["spectrum_analyser_slicer.cc"],
    hdrs = ["spectrum_analyser_slicer.h"],
    deps = [
        ":core_headers",
        ":grpc_audio_streamable",
        ":grpc_audio_streamer",
        ":spsc_ring_buffer",
        "@pocketfft//:pocketfft",
    ],
)

cc_library(
    name = "spectrum_analyser_processor",
    srcs = ["spectrum_analyser_processor.cc"],
    hdrs = ["spectrum_analyser_processor.h"],
    deps = [
        ":core_headers",
        ":spectrum_analyser_slicer",
    ],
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
    name = "mic_check",
    srcs = ["mic_check.cc"],
    hdrs = ["mic_check.h"],
    deps = [
        ":core_headers",
    ],
)

cc_library(
    name = "audio_graph",
    srcs = ["audio_graph.cc"],
    hdrs = ["audio_graph.h"],
    deps = [
        ":core_headers",
    ],
)

cc_library(
    name = "graph_builder",
    srcs = ["graph_builder.cc"],
    hdrs = ["graph_builder.h"],
    deps = [
        ":audio_graph",
        ":core_headers",
        ":gain_processor",
        ":mic_check",
        ":spectrum_analyser_processor",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@spdlog",
    ],
)

cc_library(
    name = "device_controller",
    srcs = ["device_controller.cc"],
    hdrs = ["device_controller.h"],
    linkopts = select({
        "@platforms//os:windows": [
            "-DEFAULTLIB:winmm.lib",
        ],
        "//conditions:default": [],
    }),
    deps = [
        ":core_headers",
        ":portaudio_runtime",
        "//audio/native/mixer:stereo_ring_buffer",
        "@portaudio//:portaudio",
        "@spdlog",
    ],
)

cc_library(
    name = "engine",
    srcs = ["engine.cc"],
    hdrs = ["engine.h"],
    deps = [
        ":audio_graph",
        ":config",
        ":core_headers",
        ":device_controller",
        ":graph_builder",
        ":message_loop",
        ":mic_check",
        ":spectrum_analyser_processor",
        ":spectrum_analyser_slicer",
        "//audio/native/builtin",
        "//audio/native/mixer:app_audio_router",
        "//audio/native/mixer:mixer_engine",
        "//audio/native/mixer:virtual_driver_bridge",
        "//audio/native/mixer:wasapi_app_capture",
        "//audio/native/vst3:plugin_registry",
        "//audio/native/vst3:plugin_window",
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
        ":message_loop",
        "//audio/native/vst3:plugin_registry",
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
    name = "mic_check_test",
    srcs = ["mic_check_test.cc"],
    deps = [
        ":mic_check",
        "@googletest//:gtest_main",
    ],
)

cc_test(
    name = "audio_graph_test",
    srcs = ["audio_graph_test.cc"],
    deps = [
        ":audio_graph",
        ":gain_processor",
        ":graph_builder",
        ":mic_check",
        ":spectrum_analyser_processor",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@googletest//:gtest_main",
    ],
)

cc_test(
    name = "device_controller_test",
    srcs = ["device_controller_test.cc"],
    deps = [
        ":device_controller",
        ":portaudio_runtime",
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
