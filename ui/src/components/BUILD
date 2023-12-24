load("@aspect_rules_swc//swc:defs.bzl", "swc")
load("@aspect_rules_ts//ts:defs.bzl", "ts_project")
load("@bazel_skylib//lib:partial.bzl", "partial")
# load("@npm//ui:eslint/package_json.bzl", eslint_bin = "bin")

TRANSPILER = partial.make(
    swc,
    swcrc = "//ui:.swcrc",
)

ts_project(
    name = "top_bar_ts",
    srcs = ["TopBar.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        ":button_group_icon_ts",
        "//ui/src/reducers:window_ts",
        "//ui/src/store:hooks_ts",
        "//ui:node_modules/@mui/material",
        "//ui:node_modules/@mui/icons-material",
        "//ui:node_modules/react",
        "//ui:node_modules/react-redux",
        # "//ui:node_modules/web-vitals",
    ],
)

ts_project(
    name = "button_group_icon_ts",
    srcs = ["ButtonGroupIconButton.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        "//ui:node_modules/@mui/material",
        # "//ui:node_modules/react-dom",
        # "//ui:node_modules/web-vitals",
    ],
)

ts_project(
    name = "spectrum_analyzer_ts",
    srcs = ["SpectrumAnalyzer.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        "//ui:node_modules/@mui/material",
        "//ui:node_modules/@mui/system",
        "//ui:node_modules/react",
        "//ui:node_modules/react-vega",
        "//ui:node_modules/vega",
        # "//ui:node_modules/web-vitals",
    ],
)

ts_project(
    name = "side_bar_ts",
    srcs = ["SideBar.tsx"],
    assets = [
        "ducksStroke.svg",
    ],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        # ":button_group_icon_ts",
        "//ui/src/reducers:window_ts",
        "//ui/src/store:hooks_ts",
        "//ui:node_modules/@mui/material",
        "//ui:node_modules/@mui/icons-material",
        "//ui:node_modules/react",
        "//ui:node_modules/react-router-dom",
        # "//ui:node_modules/web-vitals",
    ],
)


ts_project(
    name = "graph_toolbar_ts",
    srcs = ["GraphToolbar.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        "//ui:node_modules/@mui/icons-material",
        "//ui:node_modules/@mui/material",
         "//ui:node_modules/@mui/system",
        "//ui:node_modules/react",
        ":button_group_icon_ts",
    ],
)


ts_project(
    name = "plugin_list_ts",
    srcs = ["PluginList.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        "//ui:node_modules/@mui/icons-material",
        "//ui:node_modules/@mui/material",
         "//ui:node_modules/@mui/system",
        "//ui:node_modules/react",
    ],
)
