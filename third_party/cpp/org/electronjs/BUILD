config_setting(
    name = "windows",
    constraint_values = ["@platforms//os:windows"],
    visibility = ["//visibility:public"],
)

config_setting(
    name = "x86_64",
    constraint_values = ["@platforms//cpu:x86_64"],
    visibility = ["//visibility:public"],
)

genrule(
    name = "node_lib",
    srcs = ["@electron_node_lib//file"],
    outs = ["node.lib"],
    cmd = "cp $< $@",
)

cc_import(
    name = "node_win_lib",
    interface_library = select({
        "//:x86_64": ":node_lib",
    }),
    system_provided = 1,
)

cc_library(
    name = "node",
    hdrs = glob(["include/**/*.h"]),
    includes = [
        "include",
        "include/node",
    ],
    linkopts = select({
        "//:windows": [
            "DelayImp.lib",
            "/DELAYLOAD:\"node.exe\"",
        ],
        "//conditions:default": [],
    }),
    visibility = ["//visibility:public"],
    deps = select({
        "//:windows": [":node_win_lib"],
        "//conditions:default": [],
    }),
)
