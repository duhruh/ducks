load("@aspect_rules_js//js:defs.bzl", "js_library")
load("//:bazel/rules.bzl", "node_api_import_lib", "node_native_module")

node_api_import_lib(
    name = "node_api_lib",
    def_file = "@node_api_headers//:node_api_def",
    visibility = ["//visibility:private"],
)

node_native_module(
    name = "uiohook",
    srcs = [
        "src/uiohook_napi.cc",
    ] + select({
        "@platforms//os:windows": ["src/win_delay_load_hook.cc"],
        "//conditions:default": [],
    }),
    copts = select({
        "@platforms//os:windows": ["/std:c++20"],
        "//conditions:default": ["-std=c++20"],
    }),
    defines = [
        "NAPI_VERSION=8",
        "NAPI_DISABLE_CPP_EXCEPTIONS",
    ],
    linkopts = select({
        "@platforms//os:windows": [
            "-DEFAULTLIB:user32.lib",
        ],
        "@platforms//os:macos": ["-undefined", "dynamic_lookup"],
        "//conditions:default": [],
    }),
    visibility = ["//visibility:public"],
    deps = [
        "@node_addon_api//:node_addon_api",
    ] + select({
        "@platforms//os:windows": [":node_api_lib"],
        "//conditions:default": [],
    }),
)

exports_files(
    ["index.js"],
    visibility = ["//visibility:public"],
)

alias(
    name = "uiohook_node_bin",
    actual = ":uiohook_node",
    visibility = ["//visibility:public"],
)

js_library(
    name = "uiohook_js",
    srcs = [
        "index.d.ts",
        "index.js",
        ":uiohook_node",
    ],
    visibility = ["//visibility:public"],
)
