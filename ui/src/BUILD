load("@aspect_rules_js//js:defs.bzl", "js_library")

js_library(
    name = "src",
    srcs = glob(
        include = ["**/*"],
        exclude = [
            "BUILD",
            "**/*.test.ts",
            "**/*.test.tsx",
            "**/*.spec.ts",
            "**/*.spec.tsx",
        ],
    ),
    visibility = ["//ui:__pkg__"],
)

js_library(
    name = "test_srcs",
    srcs = glob(
        include = [
            "**/*.test.ts",
            "**/*.test.tsx",
            "**/*.spec.ts",
            "**/*.spec.tsx",
            "setupTests.ts",
        ],
        allow_empty = True,
    ),
    visibility = ["//ui:__pkg__"],
)
