load("@aspect_rules_js//js:defs.bzl", "js_test")
load("//bazel:rules.bzl", "native_js_binary")

native_js_binary(
    name = "r2_cache_proxy",
    entry_point = "r2_cache_proxy.mjs",
    visibility = ["//visibility:public"],
)

js_test(
    name = "r2_cache_proxy_test",
    data = ["r2_cache_proxy.mjs"],
    entry_point = "r2_cache_proxy_test.mjs",
)
