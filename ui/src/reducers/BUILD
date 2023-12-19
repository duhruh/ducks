
load("@aspect_rules_js//js:defs.bzl", "js_library")
load("@aspect_rules_swc//swc:defs.bzl", "swc")
load("@aspect_rules_ts//ts:defs.bzl", "ts_project")
load("@bazel_skylib//lib:partial.bzl", "partial")


TRANSPILER = partial.make(
    swc,
    swcrc = "//ui:.swcrc",
)

js_library(
    name = "reducers",
    srcs = [],
    visibility = ["//visibility:public"],
    deps = [
        ":reducers_ts",
    ],
)

ts_project(
    name = "reducers_ts",
    srcs = ["index.tsx"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    deps = [
        "//ui:node_modules/react-redux",
        "//ui:node_modules/@reduxjs/toolkit",
        "//ui:node_modules/connected-react-router",
    ],
)