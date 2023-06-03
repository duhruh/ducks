load("@//audio/tools:juce.bzl", "cc_juce_module")

package(
    default_visibility = ["//visibility:public"],
)

cc_juce_module(
    name = "analytics",
    module = "juce_analytics",
    deps = [
        ":gui_basics",
    ],
)

cc_library(
    name = "midi_data_concatenator",
    hdrs = [
        "modules/juce_audio_basics/midi/juce_MidiDataConcatenator.h",
    ],
    strip_include_prefix = "/modules/",
)

cc_juce_module(
    name = "audio_basics",
    module = "juce_audio_basics",
    deps = [
        ":core",
    ],
)

cc_juce_module(
    name = "audio_devices",
    module = "juce_audio_devices",
    deps = [
        ":audio_basics",
        ":events",
        ":graphics",
        ":midi_data_concatenator",
    ],
)

cc_juce_module(
    name = "audio_formats",
    module = "juce_audio_formats",
    deps = [
        ":audio_basics",
    ],
)

cc_juce_module(
    name = "audio_processors",
    module = "juce_audio_processors",
    deps = [
        ":audio_basics",
        ":gui_basics",
        ":gui_extra",
        ":platform_defs",
    ],
)

cc_juce_module(
    name = "audio_plugin_client",
    module = "juce_audio_plugin_client",
    srcs = glob(["modules/juce_audio_plugin_client/*.cpp"]),
    deps = [
        ":audio_basics",
        ":audio_processors",
        ":compiler_warnings",
        ":gui_basics",
        ":target_platform",
    ],
)

cc_juce_module(
    name = "audio_utils",
    module = "juce_audio_utils",
    deps = [
        ":audio_devices",
        ":audio_formats",
        ":audio_processors",
        ":gui_basics",
    ],
)

cc_juce_module(
    name = "box2d",
    module = "juce_box2d",
    deps = [
        ":graphics",
    ],
)

cc_juce_module(
    name = "core",
    module = "juce_core",
    defines = ["JUCE_GLOBAL_MODULE_SETTINGS_INCLUDED=1"],
    linkopts = [
        "-DEFAULTLIB:ole32.lib",
    ],
)

cc_library(
    name = "platform_defs",
    hdrs = ["modules/juce_core/system/juce_PlatformDefs.h"],
    strip_include_prefix = "/modules/",
)

cc_library(
    name = "target_platform",
    hdrs = ["modules/juce_core/system/juce_TargetPlatform.h"],
    strip_include_prefix = "/modules/",
)

cc_library(
    name = "compiler_warnings",
    hdrs = ["modules/juce_core/system/juce_CompilerWarnings.h"],
    includes = ["modules/juce_core/system/"],
    strip_include_prefix = "/modules/",
)

cc_juce_module(
    name = "cryptography",
    module = "juce_cryptography",
    deps = [
        ":core",
    ],
)

cc_juce_module(
    name = "data_structures",
    module = "juce_data_structures",
    deps = [
        ":events",
    ],
)

cc_juce_module(
    name = "dsp",
    module = "juce_dsp",
    deps = [
        ":audio_basics",
        ":audio_formats",
    ],
)

cc_juce_module(
    name = "events",
    module = "juce_events",
    defines = [
        "_CONSOLE=1",
    ],
    linkopts = [
        "-DEFAULTLIB:ws2_32.lib",
    ],
    deps = [
        ":core",
    ],
)

cc_juce_module(
    name = "graphics",
    module = "juce_graphics",
    deps = [
        ":core",
        ":events",
        ":zlib",
    ],
)

cc_library(
    name = "zlib",
    srcs = glob(["modules/juce_core/zip/zlib/*.c"]),
    hdrs = glob(["modules/juce_core/zip/zlib/*.h"]),
    includes = [
        "modules/juce_core/zip/zlib",
    ],
    strip_include_prefix = "/modules/",
)

cc_juce_module(
    name = "gui_basics",
    module = "juce_gui_basics",
    linkopts = [
        "-DEFAULTLIB:Gdi32.lib",
        "-DEFAULTLIB:Shell32.lib",
        "-DEFAULTLIB:OleAut32.lib",
        "-DEFAULTLIB:Comdlg32.lib",
    ],
    deps = [
        ":data_structures",
        ":graphics",
    ],
)

cc_juce_module(
    name = "gui_extra",
    module = "juce_gui_extra",
    deps = [
        ":gui_basics",
    ],
)

cc_juce_module(
    name = "opengl",
    module = "juce_opengl",
    deps = [
        ":compiler_warnings",
        ":gui_extra",
        ":target_platform",
    ],
)

cc_juce_module(
    name = "osc",
    module = "juce_osc",
    deps = [
        ":core",
        ":events",
    ],
)

cc_juce_module(
    name = "product_unlocking",
    module = "juce_product_unlocking",
    deps = [
        ":core",
        ":cryptography",
        ":events",
    ],
)

cc_juce_module(
    name = "video",
    module = "juce_video",
    deps = [
        ":gui_extra",
    ],
)
