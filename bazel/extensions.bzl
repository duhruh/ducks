
load("@bazel_tools//tools/build_defs/repo:http.bzl", "http_archive")

def _toml11_impl(_ctx):
    http_archive(
        name = "toml11",
        build_file = "@//:third_party/cpp/com/github/ToruNiina/toml11/BUILD",
        strip_prefix = "toml11-3.4.0/",
        sha256 = "bc6d733efd9216af8c119d8ac64a805578c79cc82b813e4d1d880ca128bd154d",
        url = "https://github.com/ToruNiina/toml11/archive/v3.4.0.tar.gz",
    )

toml11_repo = module_extension(
    implementation = _toml11_impl,
)

def _cli11_impl(_ctx):
    http_archive(
        name = "cli11",
        build_file = "@//:third_party/cpp/com/github/CLI11/CLI11/BUILD",
        strip_prefix = "CLI11-1.9.0/include",
        sha256 = "1851f8885ad8a93642594beae17aa8bf8b7d13604ba05a9a54a677a7fab8ce89",
        url = "https://github.com/CLIUtils/CLI11/archive/v1.9.0.zip",
    )

cli11_repo = module_extension(
    implementation = _cli11_impl,
)


def _spdlog_impl(_ctx):
    http_archive(
        name = "spdlog",
        build_file = "@//:third_party/cpp/com/github/gabime/spdlog/BUILD",
        strip_prefix = "spdlog-1.9.2/",
        sha256 = "6fff9215f5cb81760be4cc16d033526d1080427d236e86d70bb02994f85e3d38",
        url = "https://github.com/gabime/spdlog/archive/refs/tags/v1.9.2.tar.gz",
    )

spdlog_repo = module_extension(
    implementation = _spdlog_impl,
)


def _juce_impl(_ctx):
    http_archive(
        name = "juce",
        build_file = "@//:third_party/cpp/com/github/juce-framework/JUCE/BUILD",
        strip_prefix = "JUCE-7.0.5/",
        sha256 = "a44a8545858e298c3e72094ea4219c05d5f29bd36473debc7d7a935b398dc57f",
        url = "https://github.com/juce-framework/JUCE/archive/refs/tags/7.0.5.tar.gz",
    )

juce_repo = module_extension(
    implementation = _juce_impl,
)

def _asio_impl(_ctx):
    http_archive(
        name = "asio",
        build_file = "@//:third_party/cpp/net/steinberg/BUILD",
        strip_prefix = "asiosdk_2.3.3_2019-06-14",
        sha256 = "a44a8545858e298c3e72094ea4219c05d5f29bd36473debc7d7a935b398dc57f",
        url = "https://download.steinberg.net/sdk_downloads/asiosdk_2.3.3_2019-06-14.zip",
    )

asio_repo = module_extension(
    implementation = _asio_impl,
)

def _gapic_generator_csharp_impl(_ctx):
    http_archive(
        name = "gapic_generator_csharp",
        strip_prefix = "gapic-generator-csharp-1.4.17",
        urls = [
            "https://github.com/googleapis/gapic-generator-csharp/archive/refs/tags/v1.4.17.zip",
        ],
    )

grapic_generator_csharp_repo = module_extension(
    implementation = _gapic_generator_csharp_impl,
)
