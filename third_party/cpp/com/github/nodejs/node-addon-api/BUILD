config_setting(
    name = "windows",
    constraint_values = ["@platforms//os:windows"],
    visibility = ["//visibility:public"],
)

COPTS = select({
        "//:windows": [
            "/GS",
            "/DWIN32",
            "/D_CRT_SECURE_NO_DEPRECATE",
            "/D_CRT_NONSTDC_NO_DEPRECATE",
            "/GR-",
            "/GF",
            "/D_HAS_EXCEPTIONS=0",
        ],
        "//conditions:default": [
            "-D_LARGEFILE_SOURCE",
            "-D_FILE_OFFSET_BITS=64",
            "-fvisibility=hidden",
            "-fno-rtti",
            "-fno-exceptions",
        ],
    })
DEFINES = [
        "EXTERNAL_NAPI",
        "NAPI_DISABLE_CPP_EXCEPTIONS",
    ] + select({
        "//:windows": [
            "USING_UV_SHARED=1",
            "USING_V8_SHARED=1",
            "V8_DEPRECATION_WARNINGS=1",
            "BUILDING_NODE_EXTENSION",
        ],
        "//conditions:default": [],
    })

cc_library(
    name = "node_addon_api",
    hdrs = glob(["*.h"]),
    copts = COPTS,
    defines = DEFINES,
    includes = [
        ".",
    ],
    visibility = ["//visibility:public"],
    deps = ["@node_headers//:node"],
)

cc_library(
    name = "node_addon_api_electron",
    hdrs = glob(["*.h"]),
    copts = COPTS,
    defines = DEFINES,
    includes = [
        ".",
    ],
    visibility = ["//visibility:public"],
    deps = ["@electron_node_headers//:node"],
)


