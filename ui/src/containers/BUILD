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
    name = "bootstrap",
    srcs = [],
    visibility = ["//visibility:public"],
    deps = [
        ":bootstrap_ts",
    ],
)

ts_project(
    name = "bootstrap_ts",
    srcs = ["Bootstrap.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        "//ui:node_modules/react",
        "//ui:node_modules/react-redux",
        "//ui:node_modules/redux-persist",
        "//ui:node_modules/connected-react-router",
        "//ui:node_modules/@mui/material",
        "//ui:node_modules/history",
        # "//ui:node_modules/react-dom",
        # "//ui:node_modules/web-vitals",
    ],
)

ts_project(
    name = "dashboard_ts",
    srcs = ["Dashboard.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        "//ui/src/reducers:dashboard_ts",
        "//ui/src/reducers:graph_ts",
        "//ui/src/reducers:ducks_ts",
        "//ui/src/components:spectrum_analyzer_ts",
        "//ui/src/components/graph:types_ts",
        "//ui/src/store:hooks_ts",
        "//ui:node_modules/react",
        "//ui:node_modules/react-redux",
        "//ui:node_modules/react-router-dom",
        # "//ui:node_modules/redux-persist",
        # "//ui:node_modules/connected-react-router",
        "//ui:node_modules/@mui/system",
        "//ui:node_modules/@mui/material",
        "//ui:node_modules/@mui/icons-material",
        # "//ui:node_modules/history",
        # "//ui:node_modules/react-dom",
        # "//ui:node_modules/web-vitals",
    ],
)

ts_project(
    name = "login_register_ts",
    srcs = ["LoginRegister.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        "//ui:node_modules/react",
        "//ui:node_modules/react-redux",
        # "//ui:node_modules/redux-persist",
        # "//ui:node_modules/connected-react-router",
        "//ui:node_modules/@mui/system",
        "//ui:node_modules/@mui/material",
        # "//ui:node_modules/history",
        # "//ui:node_modules/react-dom",
        # "//ui:node_modules/web-vitals",
    ],
)

ts_project(
    name = "graph_editor_ts",
    srcs = ["GraphEditor.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        "//ui:node_modules/@mui/material",
        "//ui:node_modules/@mui/system",
        "//ui:node_modules/react",
        "//ui:node_modules/react-redux",
        "//ui:node_modules/react-flow-renderer",
        "//ui/src/components/graph:connection_line_ts",    
        "//ui/src/components/graph:types_ts",
        "//ui/src/components:graph_toolbar_ts",
        "//ui/src/components:plugin_list_ts",
        "//ui/src/core:utils_ts",
        "//ui/src/store:hooks_ts",
        "//ui/src/reducers:graph_ts",
        "//ui/src/reducers:plugins_ts",
        "//ui/src/reducers:dashboard_ts",
    ],
)

ts_project(
    name = "auth_route_ts",
    srcs = ["AuthRoute.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        "//ui:node_modules/react",
        "//ui:node_modules/react-redux",
        "//ui:node_modules/jwt-decode",
        "//ui/src/reducers:auth_ts",
        "//ui/src/store:hooks_ts",
        # "//ui:node_modules/redux-persist",
        # "//ui:node_modules/connected-react-router",
        # "//ui:node_modules/@mui/system",
        # "//ui:node_modules/@mui/material",
        # "//ui:node_modules/history",
        "//ui:node_modules/react-router-dom",
        # "//ui:node_modules/web-vitals",
    ],
)

ts_project(
    name = "root_ts",
    srcs = ["Root.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        ":auth_route_ts",
        ":graph_editor_ts",
        ":dashboard_ts",
        ":login_register_ts",
        "//ui/src/components:top_bar_ts",
        "//ui/src/components:side_bar_ts",
        "//ui:node_modules/react",
        "//ui:node_modules/react-router-dom",
        "//ui:node_modules/react-redux",
        # "//ui:node_modules/redux-persist",
        # "//ui:node_modules/connected-react-router",
        "//ui:node_modules/@mui/system",
        "//ui:node_modules/@mui/material",
        # "//ui:node_modules/history",
        # "//ui:node_modules/react-dom",
        # "//ui:node_modules/web-vitals",
    ],
)
