load("@bazel_tools//tools/build_defs/repo:http.bzl", "http_archive")

def cpp_deps():
    http_archive(
        name = "toml11",
        build_file = "@//:bazel/toml11/toml11.BUILD",
        strip_prefix = "toml11-3.4.0/",
        url = "https://github.com/ToruNiina/toml11/archive/v3.4.0.tar.gz",
    )

    http_archive(
        name = "cli11",
        build_file = "@//:bazel/cli11/cli11.BUILD",
        strip_prefix = "CLI11-1.9.0/include",
        url = "https://github.com/CLIUtils/CLI11/archive/v1.9.0.zip",
    )

    http_archive(
        name = "spdlog",
        build_file = "@//:bazel/spdlog/spdlog.BUILD",
        strip_prefix = "spdlog-1.9.2/",
        url = "https://github.com/gabime/spdlog/archive/refs/tags/v1.9.2.tar.gz",
    )
    http_archive(
        name = "juce",
        build_file = "@//:bazel/juce/juce.BUILD",
        strip_prefix = "JUCE-7.0.5/",
        url = "https://github.com/juce-framework/JUCE/archive/refs/tags/7.0.5.tar.gz",
    )

    http_archive(
        name = "asio",
        build_file = "@//:bazel/asio/asio.BUILD",
        strip_prefix = "asiosdk_2.3.3_2019-06-14",
        url = "https://download.steinberg.net/sdk_downloads/asiosdk_2.3.3_2019-06-14.zip",
    )

    native.new_local_repository(
        name = "vst3_sdk",
        build_file = "@//:bazel/vst/vst.BUILD",
        path = "third_party/VST3_SDK",
    )
