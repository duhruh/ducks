load("@aspect_rules_swc//swc:defs.bzl", "swc")
load("@aspect_rules_ts//ts:defs.bzl", "ts_project")
load("@bazel_skylib//lib:partial.bzl", "partial")


TRANSPILER = partial.make(
    swc,
    swcrc = "//ui:.swcrc",
)



ts_project(
    name = "utils_ts",
    srcs = ["utils.ts"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
)

ts_project(
    name = "serializer_ts",
    srcs = ["Serializer.ts"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
)