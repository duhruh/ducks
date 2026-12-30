load("@rules_cc//cc:defs.bzl", "cc_library", "cc_test")

package(
    default_visibility = ["//visibility:public"],
)

cc_library(
    name = "builtin",
    srcs = [
        "builtin_dsp_node.cc",
        "builtin_registry.cc",
        "compressor_processor.cc",
        "deesser_processor.cc",
        "denoise_processor.cc",
        "eq_processor.cc",
        "gate_processor.cc",
        "limiter_processor.cc",
        "utility_processor.cc",
    ],
    hdrs = [
        "biquad.h",
        "builtin_dsp_node.h",
        "builtin_registry.h",
        "compressor_processor.h",
        "deesser_processor.h",
        "denoise_processor.h",
        "eq_processor.h",
        "gate_processor.h",
        "limiter_processor.h",
        "utility_processor.h",
    ],
    deps = [
        "//audio/native:core_headers",
        "@pocketfft//:pocketfft",
        "@rnnoise//:rnnoise",
    ],
)

cc_test(
    name = "builtin_dsp_test",
    srcs = ["builtin_dsp_test.cc"],
    deps = [
        ":builtin",
        "//audio/native:core_headers",
        "@googletest//:gtest_main",
    ],
)
