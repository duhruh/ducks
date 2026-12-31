load("@aspect_rules_js//js:defs.bzl", "js_library")

js_library(
    name = "electron_entry",
    srcs = ["electron.js"],
    visibility = ["//visibility:public"],
)

js_library(
    name = "public",
    srcs = glob(["*.png", "*.ico", "*.json", "*.txt", "sounds/*.wav"]),
    visibility = ["//visibility:public"],
    deps = [":electron_entry"],
)

js_library(
    name = "electron",
    visibility = ["//visibility:public"],
    deps = [
        ":electron_entry",
        "//ui/electron:audio",
        "//ui/electron:ducks",
        "//ui/electron:keybinding",
        "//ui/electron:platform",
        "//ui/electron:plugin_store",
        "//ui/electron:preload",
        "//ui/electron:spawner",
        "//ui/electron:tray",
        "//ui/electron:updater",
        "//ui/electron:window",
        "//ui/electron:zip_extract",
    ],
)
