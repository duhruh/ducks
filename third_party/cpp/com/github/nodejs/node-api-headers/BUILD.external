cc_library(
    name = "headers",
    hdrs = glob(["include/**/*.h"]),
    includes = ["include"],
    visibility = ["//visibility:public"],
)

filegroup(
    name = "node_api_def",
    srcs = ["def/node_api.def"],
    visibility = ["//visibility:public"],
)

filegroup(
    name = "js_native_api_def",
    srcs = ["def/js_native_api.def"],
    visibility = ["//visibility:public"],
)
