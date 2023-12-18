cc_library(
    name = "win_delay_load_hook",
    srcs = ["src/win_delay_load_hook.cc"],
    visibility = ["//visibility:public"],
    defines = [
        "HOST_BINARY=\\\"node.exe\\\"",
    ],
    alwayslink = True,
)

filegroup(
    name = "win_delay_load_hook_source",
    srcs = [
        "src/win_delay_load_hook.cc",
    ],
    visibility = ["//visibility:public"],
)