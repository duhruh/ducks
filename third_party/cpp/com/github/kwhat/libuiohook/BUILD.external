cc_library(
    name = "uiohook",
    srcs = [
        "src/logger.c",
    ] + select({
        "@platforms//os:windows": glob(["src/windows/*.c"]),
        "@platforms//os:macos": glob(["src/darwin/*.c"]),
        "@platforms//os:linux": glob(["src/x11/*.c"]),
    }),
    hdrs = [
        "include/uiohook.h",
        "src/logger.h",
    ] + select({
        "@platforms//os:windows": glob(["src/windows/*.h"]),
        "@platforms//os:macos": glob(["src/darwin/*.h"]),
        "@platforms//os:linux": glob(["src/x11/*.h"]),
    }),
    includes = [
        "include",
        "src",
    ],
    linkopts = select({
        "@platforms//os:windows": [
            "-DEFAULTLIB:user32.lib",
            "-DEFAULTLIB:advapi32.lib",
        ],
        "@platforms//os:macos": [
            "-framework ApplicationServices",
            "-framework CoreFoundation",
        ],
        "@platforms//os:linux": [
            "-lX11",
            "-lXtst",
            "-lpthread",
        ],
    }),
    visibility = ["//visibility:public"],
)
