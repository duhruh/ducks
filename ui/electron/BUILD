load("@aspect_rules_js//js:defs.bzl", "js_library")
load("@bazel_skylib//rules:copy_file.bzl", "copy_file")
load("@bazel_skylib//rules:write_file.bzl", "write_file")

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
    name = "ducks_engine_legacy_bin",
    src = "//audio/ducks:main",
    out = "bin/ducks-engine-legacy.exe",
    is_executable = True,
)

write_file(
    name = "ducks_default_engine_file",
    content = select({
        "//audio:use_native_engine": ["native"],
        "//conditions:default": ["juce"],
    }),
    out = "config/default-engine.txt",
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
    name = "uiohook_packaged_node",
    src = "//third_party/javascript/uiohook:uiohook_node_bin",
    out = "native/uiohook/uiohook.node",
)

copy_file(
    name = "uiohook_packaged_index",
    src = "//third_party/javascript/uiohook:index.js",
    out = "native/uiohook/index.js",
)

js_library(
    name = "audio_proto",
    srcs = [":audio_proto_file"],
    visibility = ["//visibility:public"],
)

js_library(
    name = "ducks_engine",
    srcs = [
        ":ducks_default_engine_file",
        ":ducks_engine_bin",
        ":ducks_engine_legacy_bin",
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
    name = "uiohook_packaged",
    srcs = [
        ":uiohook_packaged_index",
        ":uiohook_packaged_node",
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
