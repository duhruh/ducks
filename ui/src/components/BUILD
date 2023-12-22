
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
