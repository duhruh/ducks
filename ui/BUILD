load("@aspect_rules_js//js:defs.bzl", "js_binary", "js_library", "js_run_devserver", "js_test")
load("@aspect_rules_ts//ts:defs.bzl", "ts_config")
load("@npm//:defs.bzl", "npm_link_all_packages")
load("@npm//ui:react-scripts/package_json.bzl", cra_bin = "bin")
load("@npm//ui:tsconfig-to-swcconfig/package_json.bzl", tsconfig_to_swcconfig = "bin")
load("@npm//ui:electron-builder/package_json.bzl", electron = "bin")

npm_link_all_packages()

CRA_DEPS = [
    "//ui/src",
    "//ui/public",
    ":package_json",
    ":node_modules/eslint-config-react-app",
    ":node_modules/react-dom",
    ":node_modules/react-scripts",
    ":node_modules/react",
    ":node_modules/typescript",
    ":node_modules/web-vitals",
]

ELECTRON_DEPS = [
    ":node_modules/electron",
    ":node_modules/electron-builder",
    ":node_modules/electron-is-dev",
]

electron.electron_builder(
    name = "package",
    srcs = ELECTRON_DEPS + [
        "build",
    ],
    args = [
        "build",
        "--win",
        "-c.extraMetadata.main=build/electron.js",
        "--publish",
        "never",
    ],
    chdir = package_name(),
    out_dirs = ["dist"],
)

js_run_devserver(
    name = "electron_dev",
    chdir = package_name(),
    data = CRA_DEPS + ELECTRON_DEPS,
    env = {"BROWSER": "none"},
    tool = ":devserver",
)

js_binary(
    name = "devserver",
    data = [
        ":launcher",
        ":node_modules/chalk",
        ":node_modules/concurrently",
        ":node_modules/node-abi",
        ":node_modules/wait-on",
    ],
    entry_point = "devserver.mjs",
)

cra_bin.react_scripts(
    name = "build",
    srcs = CRA_DEPS,
    args = ["build"],
    chdir = package_name(),
    env = {
        "BUILD_PATH": "./build",
        "DISABLE_ESLINT_PLUGIN": "true",
    },
    out_dirs = ["build"],
)

js_test(
    name = "build_smoke_test",
    timeout = "short",
    data = ["build"],
    entry_point = "build_smoke_test.js",
)

js_binary(
    name = "relaunch",
    data = [
        ":launcher",
        ":node_modules/chalk",
    ],
    entry_point = "relaunch.mjs",
)

js_library(
    name = "launcher",
    srcs = ["launcher.mjs"],
)

js_run_devserver(
    name = "web_dev",
    args = [
        "react",
        "node_modules/react-scripts/bin/react-scripts.js",
        "start",
    ],
    chdir = package_name(),
    data = CRA_DEPS,
    tool = ":relaunch",
)

ts_config(
    name = "tsconfig",
    src = "tsconfig.json",
    visibility = ["//visibility:public"],
)

tsconfig_to_swcconfig.t2s(
    name = "write_swcrc",
    srcs = ["tsconfig.json"],
    args = [
        "--filename",
        "$(location tsconfig.json)",
    ],
    stdout = ".swcrc",
    visibility = ["//ui:__subpackages__"],
)

js_library(
    name = "package_json",
    srcs = ["package.json"],
    visibility = ["//visibility:public"],
)

js_library(
    name = "jest_config",
    srcs = ["jest.config.js"],
    visibility = ["//visibility:public"],
)
