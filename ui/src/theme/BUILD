
load("@aspect_rules_js//js:defs.bzl", "js_library")
load("@aspect_rules_swc//swc:defs.bzl", "swc")
load("@aspect_rules_ts//ts:defs.bzl", "ts_project")
load("@bazel_skylib//lib:partial.bzl", "partial")


TRANSPILER = partial.make(
    swc,
    swcrc = "//ui:.swcrc",
)

js_library(
    name = "theme",
    srcs = [],
    visibility = ["//visibility:public"],
    deps = [
        ":theme_ts",
    ],
)

ts_project(
    name = "theme_ts",
    srcs = ["index.tsx"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    deps = [
        "//ui:node_modules/@mui/material",
    ],
)