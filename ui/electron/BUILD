load("@aspect_rules_js//js:defs.bzl", "js_library")
load("@bazel_skylib//rules:copy_file.bzl", "copy_file")

copy_file(
    name = "audio_proto_file",
    src = "//audio/proto/v1/audio:audio.proto",
    out = "proto/audio.proto",
)

copy_file(
    name = "ducks_engine_bin",
    src = "//audio/native:main",
    out = "bin/ducks-engine.exe",
    is_executable = True,
)

copy_file(
    name = "ducks_vac_installer_bin",
    src = "//tools/ducks_vac_installer:ducks-vac-installer",
    out = "bin/ducks-vac-installer.exe",
    is_executable = True,
)

copy_file(
    name = "ducks_default_config_file",
    src = "//audio:ducks.example.toml",
    out = "config/ducks.default.toml",
)

copy_file(
    name = "hotkeys_packaged_node",
    src = "//ui/native/hotkeys:hotkeys_node_bin",
    out = "native/hotkeys/hotkeys.node",
)

copy_file(
    name = "hotkeys_packaged_index",
    src = "//ui/native/hotkeys:index.js",
    out = "native/hotkeys/index.js",
)

js_library(
    name = "audio_proto",
    srcs = [":audio_proto_file"],
    visibility = ["//visibility:public"],
)

js_library(
    name = "ducks_engine",
    srcs = [
        ":ducks_engine_bin",
    ],
    visibility = ["//visibility:public"],
)

js_library(
    name = "ducks_vac_installer",
    srcs = [":ducks_vac_installer_bin"],
    visibility = ["//visibility:public"],
)

js_library(
    name = "ducks_default_config",
    srcs = [":ducks_default_config_file"],
    visibility = ["//visibility:public"],
)

js_library(
    name = "hotkeys_packaged",
    srcs = [
        ":hotkeys_packaged_index",
        ":hotkeys_packaged_node",
    ],
    visibility = ["//visibility:public"],
)

js_library(
    name = "audio",
    srcs = ["audio.js"],
    visibility = ["//visibility:public"],
    deps = [
        ":logger",
        "//ui:node_modules/electron",
    ],
)

js_library(
    name = "ducks",
    srcs = ["ducks.js"],
    visibility = ["//visibility:public"],
    deps = [
        ":audio",
        ":audio_proto",
        ":logger",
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
        "//ui/native/hotkeys:hotkeys_js",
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
    name = "tray",
    srcs = ["tray.js"],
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

js_library(
    name = "updater",
    srcs = ["updater.js"],
    visibility = ["//visibility:public"],
    deps = [
        ":logger",
        "//ui:node_modules/electron",
        "//ui:node_modules/velopack",
    ],
)

js_library(
    name = "virtual_driver",
    srcs = ["virtualDriver.js"],
    visibility = ["//visibility:public"],
    deps = [
        ":logger",
        "//ui:node_modules/electron",
    ],
)

js_library(
    name = "zip_extract",
    srcs = ["zipExtract.js"],
    visibility = ["//visibility:public"],
)

js_library(
    name = "plugin_store",
    srcs = ["pluginStore.js"],
    visibility = ["//visibility:public"],
    deps = [
        ":logger",
        ":spawner",
        ":zip_extract",
        "//ui:node_modules/electron",
    ],
)
