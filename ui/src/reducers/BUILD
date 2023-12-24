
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
    srcs = ["index.ts"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    deps = [
        ":auth_ts",
        ":window_ts",
        ":ducks_ts",
        ":graph_ts",
        ":dashboard_ts",
        ":plugins_ts",
        # "//ui/src/actions:actions",
        "//ui:node_modules/react-redux",
        "//ui:node_modules/@reduxjs/toolkit",
        "//ui:node_modules/connected-react-router",
    ],
)

ts_project(
    name = "auth_ts",
    srcs = ["auth.ts"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    deps = [
        "//ui:node_modules/@reduxjs/toolkit",
    ],
)

ts_project(
    name = "ducks_ts",
    srcs = ["ducks.ts"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    deps = [
        "//ui:node_modules/@reduxjs/toolkit",
    ],
)

ts_project(
    name = "window_ts",
    srcs = ["window.ts"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    deps = [
        "//ui:node_modules/@reduxjs/toolkit",
    ],
)

ts_project(
    name = "graph_ts",
    srcs = ["graph.ts"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    deps = [
        "//ui:node_modules/@reduxjs/toolkit",
        "//ui/src/core:serializer_ts",
        "//ui/src/core:utils_ts",
        "//ui:node_modules/react-uuid",
       "//ui/src/components/graph:types_ts",
    ],
)


ts_project(
    name = "dashboard_ts",
    srcs = ["dashboard.ts"], 
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    deps = [
        "//ui:node_modules/@reduxjs/toolkit",
         "//ui/src/core:serializer_ts",
         ":graph_ts",
    ],
)

ts_project(
    name = "plugins_ts",
    srcs = ["plugins.ts"], 
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    deps = [
        "//ui:node_modules/@reduxjs/toolkit",
        "//ui:node_modules/react-uuid",
        "//ui/src/core:serializer_ts",
        ":graph_ts",
    ],
)