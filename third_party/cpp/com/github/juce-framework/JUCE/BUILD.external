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

cc_juce_module(
    name = "animation",
    module = "juce_animation",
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
    defines = select({
        "@platforms//os:windows": [
            "JUCE_ASIO=1",
            "JUCE_ASIO_USE_EXTERNAL_SDK=1",
        ],
        "//conditions:default": [],
    }),
    linkopts = select({
        "@platforms//os:windows": [
            "-DEFAULTLIB:Winmm.lib",
        ],
        "//conditions:default": [],
    }),
    module = "juce_audio_devices",
    deps = [
        ":audio_basics",
        ":events",
        ":graphics",
        ":midi_data_concatenator",
    ] + select({
        "@platforms//os:windows": [
            "@asio//:asio",
        ],
        "//conditions:default": [],
    }),
)

cc_juce_module(
    name = "audio_formats",
    module = "juce_audio_formats",
    deps = [
        ":audio_basics",
    ],
)

cc_juce_module(
    name = "audio_processors_headless",
    defines = [
        "JUCE_PLUGINHOST_VST3=1",
        "JUCE_PLUGINHOST_VST=1",
    ],
    includes = [
        "modules/juce_audio_processors_headless/format_types/VST3_SDK",
    ],
    module = "juce_audio_processors_headless",
    deps = [
        ":audio_basics",
        ":events",
        ":platform_defs",
        "@vst3_sdk//:vst",
    ],
)

cc_juce_module(
    name = "audio_processors",
    defines = [
        "JUCE_PLUGINHOST_VST3=1",
        "JUCE_PLUGINHOST_VST=1",
    ],
    module = "juce_audio_processors",
    deps = [
        ":audio_basics",
        ":audio_processors_headless",
        ":gui_basics",
        ":gui_extra",
        ":platform_defs",
        "@vst3_sdk//:vst",
    ],
)

cc_juce_module(
    name = "audio_plugin_client",
    srcs = glob(["modules/juce_audio_plugin_client/*.cpp"]),
    module = "juce_audio_plugin_client",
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
    srcs = [
        "modules/juce_core/juce_core.cpp",
        "modules/juce_core/juce_core_CompilationTime.cpp",
    ],
    defines = [
        "JUCE_GLOBAL_MODULE_SETTINGS_INCLUDED=1",
        "JUCE_WEB_BROWSER=0",
        "JUCE_USE_CURL=0",
        "JUCE_DISPLAY_SPLASH_SCREEN=0",
    ],
    linkopts = select({
        "@platforms//os:windows": [
            "-DEFAULTLIB:ole32.lib",
            "-DEFAULTLIB:Shell32.lib",
            "-DEFAULTLIB:Shlwapi.lib",
            "-DEFAULTLIB:Version.lib",
            "-DEFAULTLIB:Rpcrt4.lib",
            "-DEFAULTLIB:Wininet.lib",
            "-DEFAULTLIB:User32.lib",
            "-DEFAULTLIB:Advapi32.lib",
            "-DEFAULTLIB:DbgHelp.lib",
        ],
        "//conditions:default": [],
    }),
    module = "juce_core",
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
    defines = [
        "_CONSOLE=1",
    ],
    linkopts = select({
        "@platforms//os:windows": [
            "-DEFAULTLIB:ws2_32.lib",
            "-DEFAULTLIB:Shcore.lib",
        ],
        "//conditions:default": [],
    }),
    module = "juce_events",
    deps = [
        ":core",
    ],
)

cc_juce_module(
    name = "graphics",
    srcs = [
        "modules/juce_graphics/juce_graphics.cpp",
        "modules/juce_graphics/juce_graphics_Harfbuzz.cpp",
        "modules/juce_graphics/juce_graphics_Sheenbidi.c",
    ],
    linkopts = select({
        "@platforms//os:windows": [
            "-DEFAULTLIB:d2d1.lib",
            "-DEFAULTLIB:dwrite.lib",
            "-DEFAULTLIB:dxgi.lib",
            "-DEFAULTLIB:d3d11.lib",
            "-DEFAULTLIB:dcomp.lib",
            "-DEFAULTLIB:dxguid.lib",
        ],
        "//conditions:default": [],
    }),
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
    srcs = [
        "modules/juce_gui_basics/juce_gui_basics.cpp",
        "modules/juce_gui_basics/juce_gui_basics_2.cpp",
        "modules/juce_gui_basics/juce_gui_basics_3.cpp",
        "modules/juce_gui_basics/juce_gui_basics_4.cpp",
        "modules/juce_gui_basics/juce_gui_basics_5.cpp",
    ],
    linkopts = select({
        "@platforms//os:windows": [
            "-DEFAULTLIB:Gdi32.lib",
            "-DEFAULTLIB:Shell32.lib",
            "-DEFAULTLIB:OleAut32.lib",
            "-DEFAULTLIB:Comdlg32.lib",
            "-DEFAULTLIB:Comctl32.lib",
            "-DEFAULTLIB:Imm32.lib",
            "-DEFAULTLIB:Dwmapi.lib",
            "-DEFAULTLIB:Vfw32.lib",
            "-DEFAULTLIB:Shcore.lib",
            "/MANIFEST:EMBED",
        ],
        "//conditions:default": [],
    }),
    module = "juce_gui_basics",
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
