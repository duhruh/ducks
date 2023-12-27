load("@aspect_rules_swc//swc:defs.bzl", "swc")
load("@aspect_rules_ts//ts:defs.bzl", "ts_project")
load("@bazel_skylib//lib:partial.bzl", "partial")

TRANSPILER = partial.make(
    swc,
    swcrc = "//ui:.swcrc",
)


ts_project(
    name = "types_ts",
    srcs = ["types.ts"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        "//ui/src/core:serializer_ts",
        ":audio_input_node_ts",
        ":audio_output_node_ts",
        ":crazy_edge_ts",
        ":midi_input_node_ts",
        ":midi_output_node_ts",
        ":plugin_node_ts",
        # "//ui:node_modules/react",
        # "//ui:node_modules/react-redux",
        # "//ui:node_modules/redux-persist",
        # "//ui:node_modules/connected-react-router",
        # "//ui:node_modules/@mui/material",
        # "//ui:node_modules/history",
        # "//ui:node_modules/react-dom",
        # "//ui:node_modules/web-vitals",
    ],
)

ts_project(
    name = "generic_node_ts",
    srcs = ["GenericNode.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        "//ui:node_modules/react",
        "//ui:node_modules/react-flow-renderer",
        "//ui:node_modules/@mui/material",
    ],
)

ts_project(
    name = "audio_input_node_ts",
    srcs = ["AudioInputNode.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        ":generic_node_ts",
        "//ui:node_modules/react",
    ],
)

ts_project(
    name = "audio_output_node_ts",
    srcs = ["AudioOutputNode.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        ":generic_node_ts",
        "//ui:node_modules/react",
    ],
)
ts_project(
    name = "smooth_step_edge_ts",
    srcs = ["SmoothStepEdge.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        ":utils_ts",
        "//ui:node_modules/react",
        "//ui:node_modules/react-flow-renderer",
    ],
)

ts_project(
    name = "utils_ts",
    srcs = ["utils.ts"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        "//ui:node_modules/react-flow-renderer",
    ],
)
ts_project(
    name = "crazy_edge_ts",
    srcs = ["CrazyEdge.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        ":smooth_step_edge_ts",
        "//ui:node_modules/react",
        "//ui:node_modules/react-uuid",
        "//ui:node_modules/@mui/material",
    ],
)


ts_project(
    name = "midi_input_node_ts",
    srcs = ["MidiInputNode.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        ":generic_node_ts",
        "//ui:node_modules/react",
    ],
)
ts_project(
    name = "midi_output_node_ts",
    srcs = ["MidiOutputNode.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        ":generic_node_ts",
        "//ui:node_modules/react",
    ],
)


ts_project(
    name = "plugin_node_ts",
    srcs = ["PluginNode.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        ":generic_node_ts",
        "//ui/src/components:button_group_icon_ts",
        "//ui:node_modules/react",
        "//ui:node_modules/@mui/icons-material",
        "//ui:node_modules/@mui/material",
    ],
)



ts_project(
    name = "connection_line_ts",
    srcs = ["ConnectionLine.tsx"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        "//ui:node_modules/@emotion/react",
        "//ui:node_modules/react",
    ],
)