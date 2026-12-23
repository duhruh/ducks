cc_library(
    name = "node_addon_api",
    hdrs = glob(["*.h"]),
    defines = [
        "NAPI_VERSION=8",
        "NAPI_DISABLE_CPP_EXCEPTIONS",
    ],
    includes = ["."],
    visibility = ["//visibility:public"],
    deps = ["@node_api_headers//:headers"],
)
