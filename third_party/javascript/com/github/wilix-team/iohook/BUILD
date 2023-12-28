load("//:bazel/rules.bzl", "node_native_module")
load("@aspect_rules_js//js:defs.bzl", "js_library")

js_library(
    name = "iohook_js",
    srcs = [
        "index.js",
        ":iohook_node",
    ],
    visibility = ["//visibility:public"],
)

cc_library(
    name = "uiohook",
    hdrs = ["libuiohook/include/uiohook.h"],
    strip_include_prefix = "libuiohook/include/",
)

cc_library(
    name = "windows_deps",
    srcs = glob([
        "libuiohook/src/windows/*.c",
    ]),
    hdrs = glob([
        "libuiohook/src/windows/*.h",
    ]),
    linkopts = [
        "-DEFAULTLIB:user32.lib",
        "-DEFAULTLIB:Advapi32.lib",
    ],
    deps = [
        ":logger",
        ":uiohook",
    ],
)

cc_library(
    name = "logger",
    srcs = ["libuiohook/src/logger.c"],
    hdrs = ["libuiohook/src/logger.h"],
    strip_include_prefix = "libuiohook/src",
    deps = [":uiohook"],
)

node_native_module(
    name = "iohook",
    srcs = [
        "src/iohook.cc",
    ],
    hdrs = [
        "src/iohook.h",
    ],
    deps = [
        ":windows_deps",
        "@nan",
        "@node_addon_api//:node_addon_api_electron",
        "@node_gyp//:win_delay_load_hook",
    ],
)
