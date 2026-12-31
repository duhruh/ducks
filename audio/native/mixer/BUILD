load("@rules_cc//cc:defs.bzl", "cc_library", "cc_test")

package(
    default_visibility = ["//visibility:public"],
)

cc_library(
    name = "device_endpoint",
    srcs = ["device_endpoint.cc"],
    hdrs = ["device_endpoint.h"],
    deps = [
        "//audio/ducks/mixer:stereo_ring_buffer",
        "//audio/native:portaudio_runtime",
        "@portaudio//:portaudio",
        "@spdlog",
    ],
)

cc_library(
    name = "soundboard_player",
    srcs = ["soundboard_player.cc"],
    hdrs = ["soundboard_player.h"],
    linkopts = select({
        "@platforms//os:windows": [
            "mfplat.lib",
            "mfreadwrite.lib",
            "mfuuid.lib",
            "ole32.lib",
        ],
        "//conditions:default": [],
    }),
    deps = [
        "//audio/native:core_headers",
        "@dr_libs//:dr_libs",
        "@spdlog",
        "@stb//:stb_vorbis",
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
        ":device_endpoint",
        ":soundboard_player",
        "//audio/ducks/mixer:app_audio_router",
        "//audio/ducks/mixer:stereo_ring_buffer",
        "//audio/ducks/mixer:virtual_driver_bridge",
        "//audio/ducks/mixer:wasapi_app_capture",
        "//audio/native:core_headers",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@spdlog",
    ],
)

cc_test(
    name = "mixer_engine_test",
    srcs = ["mixer_engine_test.cc"],
    deps = [
        ":mixer_engine",
        ":soundboard_player",
        "//audio/ducks/mixer:app_audio_router",
        "//audio/ducks/mixer:stereo_ring_buffer",
        "//audio/ducks/mixer:virtual_driver_bridge",
        "//audio/native:core_headers",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@googletest//:gtest_main",
    ],
)
