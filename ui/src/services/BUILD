load("@aspect_rules_swc//swc:defs.bzl", "swc")
load("@aspect_rules_ts//ts:defs.bzl", "ts_project")
load("@bazel_skylib//lib:partial.bzl", "partial")


TRANSPILER = partial.make(
    swc,
    swcrc = "//ui:.swcrc",
)



ts_project(
    name = "configure_services_ts",
    srcs = ["configureServices.ts"],
    declaration = True,
    resolve_json_module = True,
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    visibility = ["//visibility:public"],
    deps = [
        ":audio_service_ts",
        ":auth_service_ts",
        ":graph_service_ts",
        ":native_keybind_service_ts",
        ":process_runner_ts",
        ":window_service_ts",
    ],
)


ts_project(
    name = "audio_service_ts",
    srcs = ["AudioService.ts"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    deps = [
        "//ui:node_modules/react-uuid",
    ]
)

ts_project(
    name = "auth_service_ts",
    srcs = ["AuthService.ts"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    deps = [
        # "//ui:node_modules/swagger-client",
    ]
)

ts_project(
    name = "graph_service_ts",
    srcs = ["GraphService.ts"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    deps = [
        # "//ui:node_modules/swagger-client",
    ]
)

ts_project(
    name = "native_keybind_service_ts",
    srcs = ["NativeKeybindService.ts"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
    deps = [
        "//ui/src/core:utils_ts",
    ]
)


ts_project(
    name = "process_runner_ts",
    srcs = ["ProcessRunner.ts"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
)

ts_project(
    name = "window_service_ts",
    srcs = ["WindowService.ts"],
    declaration = True,
    resolve_json_module = True,
    visibility = ["//visibility:public"],
    transpiler = TRANSPILER,
    tsconfig = "//ui:tsconfig",
)