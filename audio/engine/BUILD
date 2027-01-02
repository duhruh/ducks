load("@rules_cc//cc:defs.bzl", "cc_library", "cc_test")

package(
    default_visibility = ["//visibility:public"],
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
    name = "audio_streamer",
    hdrs = ["audio_streamer.h"],
)

cc_library(
    name = "audio_streamable",
    hdrs = ["audio_streamable.h"],
    deps = [
        ":audio_streamer",
    ],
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
        ":audio_streamable",
        ":audio_streamer",
        ":core_headers",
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
        "//audio/engine/mixer:stereo_ring_buffer",
        "@portaudio//:portaudio",
        "@spdlog",
    ],
)

# Umbrella target re-exporting all standalone Ducks Audio Engine library modules.
cc_library(
    name = "engine",
    deps = [
        ":audio_graph",
        ":audio_streamable",
        ":audio_streamer",
        ":core_headers",
        ":device_controller",
        ":gain_processor",
        ":message_loop",
        ":mic_check",
        ":portaudio_runtime",
        ":spectrum_analyser_processor",
        ":spectrum_analyser_slicer",
        ":spsc_ring_buffer",
        "//audio/engine/builtin",
        "//audio/engine/mixer:app_audio_router",
        "//audio/engine/mixer:device_endpoint",
        "//audio/engine/mixer:soundboard_player",
        "//audio/engine/mixer:stereo_ring_buffer",
        "//audio/engine/mixer:virtual_driver_bridge",
        "//audio/engine/mixer:wasapi_app_capture",
        "//audio/engine/vst3:vst3_host",
        "//audio/engine/vst3:vst3_scanner",
        "//audio/engine/vst3:vst3_state",
    ],
)

cc_test(
    name = "spectrum_analyser_slicer_test",
    srcs = ["spectrum_analyser_slicer_test.cc"],
    deps = [
        ":audio_streamer",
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
    name = "device_controller_test",
    srcs = ["device_controller_test.cc"],
    deps = [
        ":device_controller",
        ":portaudio_runtime",
        "@googletest//:gtest_main",
    ],
)
