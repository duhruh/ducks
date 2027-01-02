load("@aspect_rules_js//js:defs.bzl", "js_library")
load("@bazel_skylib//rules:common_settings.bzl", "string_flag")
load("//bazel:rules.bzl", "native_js_binary", "vite_env_file")
load("@npm//:defs.bzl", "npm_link_all_packages")
load("@npm//ui:electron-builder/package_json.bzl", electron_builder_bin = "bin")
load("@npm//ui:eslint/package_json.bzl", eslint_bin = "bin")
load("@npm//ui:typescript/package_json.bzl", tsc_bin = "bin")
load("@npm//ui:vite/package_json.bzl", vite_bin = "bin")
load("@npm//ui:vitest/package_json.bzl", vitest_bin = "bin")

npm_link_all_packages()

UI_DEPS = [
    "//ui/src",
    "//ui/public",
    ":index_html",
    ":vite_config",
    ":tsconfig",
    ":package_json",
    ":node_modules/@emotion/react",
    ":node_modules/@emotion/styled",
    ":node_modules/@mui/icons-material",
    ":node_modules/@mui/material",
    ":node_modules/@reduxjs/toolkit",
    ":node_modules/@types/node",
    ":node_modules/@types/qrcode",
    ":node_modules/@types/react",
    ":node_modules/@types/react-dom",
    ":node_modules/@vitejs/plugin-react",
    ":node_modules/@xyflow/react",
    ":node_modules/firebase",
    ":node_modules/jwt-decode",
    ":node_modules/qrcode",
    ":node_modules/react",
    ":node_modules/react-dom",
    ":node_modules/react-redux",
    ":node_modules/react-router-dom",
    ":node_modules/redux-persist",
    ":node_modules/typescript",
    ":node_modules/vite",
    ":node_modules/vite-plugin-svgr",
    ":node_modules/vitest",
]

TEST_DEPS = UI_DEPS + [
    "//ui/src:test_srcs",
    "//ui/electron:audio",
    "//ui/electron:logger",
    "//ui/electron:plugin_store",
    "//ui/electron:spawner",
    "//ui/electron:tray",
    "//ui/electron:updater",
    "//ui/electron:zip_extract",
    ":vitest_case_fix",
    ":node_modules/@testing-library/jest-dom",
    ":node_modules/@testing-library/react",
    ":node_modules/@testing-library/user-event",
    ":node_modules/electron",
    ":node_modules/jsdom",
    ":node_modules/velopack",
    ":node_modules/winston",
]

ELECTRON_DEPS = [
    "//ui/electron:audio",
    "//ui/electron:ducks",
    "//ui/electron:keybinding",
    "//ui/electron:logger",
    "//ui/electron:platform",
    "//ui/electron:plugin_store",
    "//ui/electron:preload",
    "//ui/electron:spawner",
    "//ui/electron:tray",
    "//ui/electron:updater",
    "//ui/electron:virtual_driver",
    "//ui/electron:window",
    "//ui/electron:zip_extract",
    "//ui/public:electron",
    "//ui/electron:audio_proto",
    "//third_party/javascript/uiohook:uiohook_js",
    ":node_modules/@grpc/grpc-js",
    ":node_modules/@grpc/proto-loader",
    ":node_modules/electron",
    ":node_modules/electron-builder",
    ":node_modules/velopack",
    ":node_modules/winston",
]

PACKAGE_RESOURCES = [
    "//ui/electron:ducks_engine",
    "//ui/electron:ducks_vac_installer",
    "//ui/electron:ducks_default_config",
    "//ui/electron:uiohook_packaged",
]

string_flag(
    name = "vite_enable_cloud_accounts",
    build_setting_default = "",
    visibility = ["//visibility:public"],
)

string_flag(
    name = "vite_auth_url",
    build_setting_default = "",
    visibility = ["//visibility:public"],
)

string_flag(
    name = "vite_graph_url",
    build_setting_default = "",
    visibility = ["//visibility:public"],
)

string_flag(
    name = "vite_firebase_api_key",
    build_setting_default = "",
    visibility = ["//visibility:public"],
)

string_flag(
    name = "vite_firebase_auth_domain",
    build_setting_default = "",
    visibility = ["//visibility:public"],
)

string_flag(
    name = "vite_firebase_project_id",
    build_setting_default = "",
    visibility = ["//visibility:public"],
)

vite_env_file(
    name = "vite_env",
    out = ".env.production.local",
    vars = {
        ":vite_auth_url": "VITE_AUTH_URL",
        ":vite_enable_cloud_accounts": "VITE_ENABLE_CLOUD_ACCOUNTS",
        ":vite_firebase_api_key": "VITE_FIREBASE_API_KEY",
        ":vite_firebase_auth_domain": "VITE_FIREBASE_AUTH_DOMAIN",
        ":vite_firebase_project_id": "VITE_FIREBASE_PROJECT_ID",
        ":vite_graph_url": "VITE_GRAPH_URL",
    },
)

vite_bin.vite(
    name = "build",
    srcs = UI_DEPS + [":vite_env"],
    args = ["build"],
    chdir = package_name(),
    out_dirs = ["build"],
    visibility = ["//visibility:public"],
)

tsc_bin.tsc_test(
    name = "typecheck",
    args = [
        "--project",
        "tsconfig.json",
        "--noEmit",
    ],
    chdir = package_name(),
    data = TEST_DEPS,
)

vitest_bin.vitest_test(
    name = "test",
    args = [
        "run",
        "--config",
        "vite.config.ts",
    ],
    chdir = package_name(),
    data = TEST_DEPS,
)

eslint_bin.eslint_test(
    name = "lint",
    args = [
        "--config",
        "eslint.config.mjs",
        "src",
    ],
    chdir = package_name(),
    data = UI_DEPS + [
        ":eslint_config",
        ":node_modules/@eslint/js",
        ":node_modules/eslint",
        ":node_modules/eslint-plugin-react-hooks",
        ":node_modules/eslint-plugin-react-refresh",
        ":node_modules/globals",
        ":node_modules/typescript-eslint",
    ],
)

electron_builder_bin.electron_builder(
    name = "package",
    srcs = ELECTRON_DEPS + PACKAGE_RESOURCES + [
        "//ui/public",
        ":build",
        ":package_json",
    ],
    args = [
        "build",
        "--win",
        "--x64",
        "--dir",
        "-c.extraMetadata.main=build/electron.js",
        "--publish",
        "never",
    ],
    chdir = package_name(),
    out_dirs = ["dist"],
)

native_js_binary(
    name = "web_dev",
    args = [
        "vite",
        "node_modules/vite/bin/vite.js",
        "--host",
        "127.0.0.1",
        "--port",
        "5173",
    ],
    chdir = package_name(),
    data = UI_DEPS + [
        ":launcher",
        ":node_modules/chalk",
    ],
    entry_point = "relaunch.mjs",
)

native_js_binary(
    name = "electron_dev",
    chdir = package_name(),
    data = UI_DEPS + ELECTRON_DEPS + [
        ":launcher",
        ":node_modules/chalk",
        ":node_modules/concurrently",
        ":node_modules/wait-on",
    ] + select({
        "@platforms//os:windows": [
            "@electron_win_x64//:electron_exe",
            "@electron_win_x64//:runtime_files",
        ],
        "//conditions:default": [],
    }),
    entry_point = "devserver.mjs",
    env = select({
        "@platforms//os:windows": {
            "ELECTRON_BIN": "$(rlocationpath @electron_win_x64//:electron_exe)",
        },
        "//conditions:default": {},
    }),
    no_copy_to_bin = select({
        "@platforms//os:windows": [
            "@electron_win_x64//:electron_exe",
            "@electron_win_x64//:runtime_files",
        ],
        "//conditions:default": [],
    }),
)

native_js_binary(
    name = "stack_dev",
    chdir = package_name(),
    data = UI_DEPS + ELECTRON_DEPS + [
        "//audio:ducks.example.toml",
        "//audio/ducks:main",
        "//audio/native:main",
        "//backend:ducks.dev.toml",
        "//backend/cmd:main",
        ":launcher",
        ":node_modules/chalk",
        ":node_modules/concurrently",
        ":node_modules/wait-on",
    ] + select({
        "@platforms//os:windows": [
            "@electron_win_x64//:electron_exe",
            "@electron_win_x64//:runtime_files",
        ],
        "//conditions:default": [],
    }),
    entry_point = "stack_dev.mjs",
    env = select({
        "@platforms//os:windows": {
            "AUDIO_BIN": "$(rlocationpath //audio/ducks:main)",
            "NATIVE_AUDIO_BIN": "$(rlocationpath //audio/native:main)",
            "AUDIO_CONFIG": "$(rlocationpath //audio:ducks.example.toml)",
            "BACKEND_BIN": "$(rlocationpath //backend/cmd:main)",
            "BACKEND_CONFIG": "$(rlocationpath //backend:ducks.dev.toml)",
            "ELECTRON_BIN": "$(rlocationpath @electron_win_x64//:electron_exe)",
        },
        "//conditions:default": {
            "AUDIO_BIN": "$(rlocationpath //audio/ducks:main)",
            "NATIVE_AUDIO_BIN": "$(rlocationpath //audio/native:main)",
            "AUDIO_CONFIG": "$(rlocationpath //audio:ducks.example.toml)",
            "BACKEND_BIN": "$(rlocationpath //backend/cmd:main)",
            "BACKEND_CONFIG": "$(rlocationpath //backend:ducks.dev.toml)",
        },
    }),
    no_copy_to_bin = [
        "//audio:ducks.example.toml",
        "//audio/ducks:main",
        "//audio/native:main",
        "//backend:ducks.dev.toml",
        "//backend/cmd:main",
    ] + select({
        "@platforms//os:windows": [
            "@electron_win_x64//:electron_exe",
            "@electron_win_x64//:runtime_files",
        ],
        "//conditions:default": [],
    }),
    visibility = ["//visibility:public"],
)

js_library(
    name = "launcher",
    srcs = ["launcher.mjs"],
)

js_library(
    name = "index_html",
    srcs = ["index.html"],
)

js_library(
    name = "vite_config",
    srcs = ["vite.config.ts"],
)

js_library(
    name = "vitest_case_fix",
    srcs = ["vitest.case-fix.mjs"],
)

js_library(
    name = "tsconfig",
    srcs = ["tsconfig.json"],
)

js_library(
    name = "eslint_config",
    srcs = ["eslint.config.mjs"],
)

js_library(
    name = "package_json",
    srcs = ["package.json"],
    visibility = ["//visibility:public"],
)
