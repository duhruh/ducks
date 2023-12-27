
# load("@aspect_rules_jest//jest:defs.bzl", "jest_test")
load("@aspect_rules_js//js:defs.bzl", "js_library")
load("@aspect_rules_swc//swc:defs.bzl", "swc")
load("@aspect_rules_ts//ts:defs.bzl", "ts_project")
load("@bazel_skylib//lib:partial.bzl", "partial")
# load("@npm//ui:eslint/package_json.bzl", eslint_bin = "bin")


TRANSPILER = partial.make(
    swc,
    swcrc = "//ui:.swcrc",
)

js_library(
    name = "store",
    srcs = [],
    visibility = ["//visibility:public"],
    deps = [
        ":store_ts",
    ],
)

ts_project(
    name = "store_ts",
    srcs = ["index.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [

        "//ui/src/services:configure_services_ts",
        "//ui:node_modules/@reduxjs/toolkit",
        "//ui:node_modules/react",
        "//ui:node_modules/react-redux",
        "//ui:node_modules/redux-thunk",
        "//ui:node_modules/redux-persist",
        "//ui:node_modules/connected-react-router",
        "//ui:node_modules/history",

        "//ui/src/reducers:reducers_ts",
        # "//ui:node_modules/react-dom",
        # "//ui:node_modules/web-vitals",
    ],
)


ts_project(
    name = "defaults_ts",
    srcs = ["defaults.tsx"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
)

ts_project(
    name = "types_ts",
    srcs = ["types.ts"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    deps = [
        ":store_ts",
    ],
)

ts_project(
    name = "hooks_ts",
    srcs = ["hooks.ts"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    deps = [
        ":types_ts",
         "//ui:node_modules/react-redux",
    ],
)