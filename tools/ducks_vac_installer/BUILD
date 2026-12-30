load("@rules_cc//cc:defs.bzl", "cc_binary")

package(
    default_visibility = ["//visibility:public"],
)

cc_binary(
    name = "ducks-vac-installer",
    srcs = ["main.cc"],
    linkopts = select({
        "@platforms//os:windows": [
            "setupapi.lib",
            "newdev.lib",
            "cfgmgr32.lib",
            "wintrust.lib",
            "crypt32.lib",
            "ntdll.lib",
            "advapi32.lib",
        ],
        "//conditions:default": [],
    }),
)
