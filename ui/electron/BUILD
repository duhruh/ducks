load("@aspect_rules_js//js:defs.bzl", "js_library")

js_library(
    name = "audio",
    srcs = ["audio.js"],
    visibility = ["//visibility:public"],
    deps = [
        ":logger",
    ],
)

js_library(
    name = "ducks",
    srcs = ["ducks.js"],
    visibility = ["//visibility:public"],
    deps = [
        ":logger",
        "//audio/proto/v1/audio:audio_js_dep",
        "//ui:node_modules/@grpc/grpc-js",
        "//ui:node_modules/@grpc/proto-loader",
        "//ui:node_modules/electron",
    ],
)

js_library(
    name = "keybinding",
    srcs = ["keybinding.js"],
    visibility = ["//visibility:public"],
    deps = [
        ":logger",
        "//third_party/javascript/uiohook:uiohook_js",
        "//ui:node_modules/electron",
    ],
)

js_library(
    name = "logger",
    srcs = ["logger.js"],
    visibility = ["//visibility:public"],
    deps = [
        "//ui:node_modules/winston",
    ],
)

js_library(
    name = "preload",
    srcs = ["preload.js"],
    visibility = ["//visibility:public"],
    deps = [
        "//ui:node_modules/electron",
    ],
)

js_library(
    name = "spawner",
    srcs = ["spawner.js"],
    visibility = ["//visibility:public"],
    deps = [
        ":logger",
        "//ui:node_modules/electron",
    ],
)

js_library(
    name = "window",
    srcs = ["window.js"],
    visibility = ["//visibility:public"],
    deps = [
        ":logger",
        "//ui:node_modules/electron",
    ],
)

js_library(
    name = "platform",
    srcs = ["platform.js"],
    visibility = ["//visibility:public"],
    deps = [
        "//ui:node_modules/electron",
    ],
)
