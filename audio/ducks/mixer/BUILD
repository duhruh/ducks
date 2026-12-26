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
        ],
        "//conditions:default": [],
    }),
    deps = [
        ":stereo_ring_buffer",
        "@spdlog",
    ],
)

cc_library(
    name = "device_endpoint",
    srcs = ["device_endpoint.cc"],
    hdrs = ["device_endpoint.h"],
    deps = [
        ":stereo_ring_buffer",
        "@juce//:audio_devices",
        "@juce//:core",
        "@spdlog",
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
        ":stereo_ring_buffer",
        ":wasapi_app_capture",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@juce//:audio_processors",
        "@juce//:core",
        "@spdlog",
    ],
)

cc_test(
    name = "mixer_engine_test",
    srcs = ["mixer_engine_test.cc"],
    deps = [
        ":mixer_engine",
        ":stereo_ring_buffer",
        "//audio/ducks/builtin",
        "//audio/proto/v1/audio:audio_cc_proto",
        "@googletest//:gtest_main",
        "@juce//:audio_processors",
    ],
)
