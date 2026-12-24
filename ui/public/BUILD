load("@aspect_rules_js//js:defs.bzl", "js_library")

js_library(
    name = "public",
    srcs = glob(["*.png", "*.ico", "*.json", "*.txt"]),
    visibility = ["//visibility:public"],
)

js_library(
    name = "electron",
    srcs = ["electron.js"],
    visibility = ["//visibility:public"],
    deps = [
        "//ui/electron:audio",
        "//ui/electron:ducks",
        "//ui/electron:keybinding",
        "//ui/electron:platform",
        "//ui/electron:plugin_store",
        "//ui/electron:preload",
        "//ui/electron:spawner",
        "//ui/electron:updater",
        "//ui/electron:window",
        "//ui/electron:zip_extract",
    ],
)
