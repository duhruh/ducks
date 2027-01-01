load("@rules_cc//cc:defs.bzl", "cc_library", "cc_test")

package(
    default_visibility = ["//visibility:public"],
)

cc_library(
    name = "stereo_ring_buffer",
    hdrs = ["stereo_ring_buffer.h"],
)

cc_library(
    name = "wasapi_app_capture",
    srcs = ["wasapi_app_capture.cc"],
    hdrs = ["wasapi_app_capture.h"],
    linkopts = select({
        "@platforms//os:windows": [
            "ole32.lib",
            "mmdevapi.lib",
            "uuid.lib",
            "avrt.lib",
            "winmm.lib",
            "propsys.lib",
        ],
        "//conditions:default": [],
    }),
    deps = [
        ":app_audio_router",
        ":stereo_ring_buffer",
        "@spdlog",
    ],
)

cc_library(
    name = "virtual_driver_bridge",
    srcs = ["virtual_driver_bridge.cc"],
    hdrs = ["virtual_driver_bridge.h"],
    deps = [
        "@spdlog",
    ],
)

cc_library(
    name = "app_audio_router",
    srcs = ["app_audio_router.cc"],
    hdrs = ["app_audio_router.h"],
    linkopts = select({
        "@platforms//os:windows": [
            "ole32.lib",
            "mmdevapi.lib",
            "uuid.lib",
            "avrt.lib",
            "winmm.lib",
            "propsys.lib",
        ],
        "//conditions:default": [],
    }),
    deps = [
        "@spdlog",
    ],
)

cc_library(
    name = "device_endpoint",
    srcs = ["device_endpoint.cc"],
    hdrs = ["device_endpoint.h"],
    deps = [
        ":stereo_ring_buffer",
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
        ":app_audio_router",
        ":device_endpoint",
        ":soundboard_player",
        ":stereo_ring_buffer",
        ":virtual_driver_bridge",
        ":wasapi_app_capture",
        "//audio/native:core_headers",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@spdlog",
    ],
)

cc_test(
    name = "mixer_engine_test",
    srcs = ["mixer_engine_test.cc"],
    deps = [
        ":app_audio_router",
        ":mixer_engine",
        ":soundboard_player",
        ":stereo_ring_buffer",
        ":virtual_driver_bridge",
        "//audio/native:core_headers",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@googletest//:gtest_main",
    ],
)
