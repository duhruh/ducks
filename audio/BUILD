load("@bazel_skylib//rules:common_settings.bzl", "bool_flag", "string_flag")

exports_files(
    ["ducks.example.toml"],
    visibility = ["//visibility:public"],
)

string_flag(
    name = "engine",
    build_setting_default = "native",
    values = [
        "juce",
        "native",
    ],
    visibility = ["//visibility:public"],
)

config_setting(
    name = "use_native_engine",
    flag_values = {":engine": "native"},
    visibility = ["//visibility:public"],
)

bool_flag(
    name = "enable_asio",
    build_setting_default = True,
    visibility = ["//visibility:public"],
)

config_setting(
    name = "asio_enabled",
    flag_values = {":enable_asio": "True"},
    visibility = ["//visibility:public"],
)
