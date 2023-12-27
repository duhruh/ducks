load("@aspect_rules_js//js:defs.bzl", "js_library")


js_library(
    name = "public",
    srcs = glob(["*.png", "*.ico", "*.html", "*.json", "*.txt"]),
    deps = [
        ":electron",
        # "//third_party/javascript/com/github/wilix-team/iohook:iohook_js",
    ],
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
       "//ui/electron:spawner",
       "//ui/electron:window",
       "//ui/electron:platform",
    ],
)
