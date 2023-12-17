load("@bazel_tools//tools/build_defs/repo:http.bzl", "http_archive")

def archives():
    # Protobuf
    http_archive(
        name = "rules_proto",
        sha256 = "dc3fb206a2cb3441b485eb1e423165b231235a1ea9b031b4433cf7bc1fa460dd",
        strip_prefix = "rules_proto-5.3.0-21.7",
        urls = [
            "https://github.com/bazelbuild/rules_proto/archive/refs/tags/5.3.0-21.7.tar.gz",
        ],
    )
    # GRPC Gateway
    http_archive(
        name = "com_github_grpc_ecosystem_grpc_gateway",
        sha256 = "32772458056b867e5a0306d39c34f6b7c6ae6ce009e12e70f03bdb227e8f56d4",
        strip_prefix = "grpc-gateway-2.15.2",
        urls = ["https://github.com/grpc-ecosystem/grpc-gateway/archive/refs/tags/v2.15.2.zip"],
    )

    # GRPC protobuf
    http_archive(
        name = "rules_proto_grpc",
        sha256 = "928e4205f701b7798ce32f3d2171c1918b363e9a600390a25c876f075f1efc0a",
        strip_prefix = "rules_proto_grpc-4.4.0",
        urls = ["https://github.com/rules-proto-grpc/rules_proto_grpc/releases/download/4.4.0/rules_proto_grpc-4.4.0.tar.gz"],
    )

    # GRPC
    http_archive(
        name = "com_github_grpc_grpc",
        strip_prefix = "grpc-1.52.2",
        sha256 = "5086b72b285bfeb6feb71a39dc5e8e452a64bf477eb5054d767c164b366b0c52",
        urls = [
            "https://github.com/grpc/grpc/archive/refs/tags/v1.52.2.tar.gz",
        ],
    )

    # Golang
    http_archive(
        name = "io_bazel_rules_go",
        sha256 = "6dc2da7ab4cf5d7bfc7c949776b1b7c733f05e56edc4bcd9022bb249d2e2a996",
        urls = [
            "https://mirror.bazel.build/github.com/bazelbuild/rules_go/releases/download/v0.39.1/rules_go-v0.39.1.zip",
            "https://github.com/bazelbuild/rules_go/releases/download/v0.39.1/rules_go-v0.39.1.zip",
        ],
    )
    
    # Bazel build file generator supports go
    http_archive(
        name = "bazel_gazelle",
        sha256 = "727f3e4edd96ea20c29e8c2ca9e8d2af724d8c7778e7923a854b2c80952bc405",
        urls = [
            "https://mirror.bazel.build/github.com/bazelbuild/bazel-gazelle/releases/download/v0.30.0/bazel-gazelle-v0.30.0.tar.gz",
            "https://github.com/bazelbuild/bazel-gazelle/releases/download/v0.30.0/bazel-gazelle-v0.30.0.tar.gz",
        ],
    )

    # CPP audio deps
    http_archive(
        name = "toml11",
        build_file = "@//:third_party/cpp/com/github/ToruNiina/toml11/BUILD",
        strip_prefix = "toml11-3.4.0/",
        sha256 = "bc6d733efd9216af8c119d8ac64a805578c79cc82b813e4d1d880ca128bd154d",
        url = "https://github.com/ToruNiina/toml11/archive/v3.4.0.tar.gz",
    )

    http_archive(
        name = "cli11",
        build_file = "@//:third_party/cpp/com/github/CLI11/CLI11/BUILD",
        strip_prefix = "CLI11-1.9.0/include",
        url = "https://github.com/CLIUtils/CLI11/archive/v1.9.0.zip",
    )

    http_archive(
        name = "spdlog",
        build_file = "@//:third_party/cpp/com/github/gabime/spdlog/BUILD",
        strip_prefix = "spdlog-1.9.2/",
        sha256 = "6fff9215f5cb81760be4cc16d033526d1080427d236e86d70bb02994f85e3d38",
        url = "https://github.com/gabime/spdlog/archive/refs/tags/v1.9.2.tar.gz",
    )

    http_archive(
        name = "juce",
        build_file = "@//:third_party/cpp/com/github/juce-framework/JUCE/BUILD",
        strip_prefix = "JUCE-7.0.5/",
        sha256 = "a44a8545858e298c3e72094ea4219c05d5f29bd36473debc7d7a935b398dc57f",
        url = "https://github.com/juce-framework/JUCE/archive/refs/tags/7.0.5.tar.gz",
    )

    http_archive(
        name = "asio",
        build_file = "@//:third_party/cpp/net/steinberg/BUILD",
        strip_prefix = "asiosdk_2.3.3_2019-06-14",
        url = "https://download.steinberg.net/sdk_downloads/asiosdk_2.3.3_2019-06-14.zip",
    )

    native.new_local_repository(
        name = "vst3_sdk",
        build_file = "@//:third_party/cpp/steinbergmedia/vst3sdk/BUILD",
        path = "third_party/cpp/steinbergmedia/vst3sdk",
    )

    http_archive(
        name = "gapic_generator_csharp",
        strip_prefix = "gapic-generator-csharp-1.4.17",
        urls = [
            "https://github.com/googleapis/gapic-generator-csharp/archive/refs/tags/v1.4.17.zip",
        ],
    )
    
    http_archive(
        name = "hedron_compile_commands",

        # Replace the commit hash in both places (below) with the latest, rather than using the stale one here.
        # Even better, set up Renovate and let it do the work for you (see "Suggestion: Updates" in the README).
        url = "https://github.com/hedronvision/bazel-compile-commands-extractor/archive/3dddf205a1f5cde20faf2444c1757abe0564ff4c.tar.gz",
        strip_prefix = "bazel-compile-commands-extractor-3dddf205a1f5cde20faf2444c1757abe0564ff4c",
        sha256 = "3cd0e49f0f4a6d406c1d74b53b7616f5e24f5fd319eafc1bf8eee6e14124d115",
        # When you first run this tool, it'll recommend a sha256 hash to put here with a message like: "DEBUG: Rule 'hedron_compile_commands' indicated that a canonical reproducible form can be obtained by modifying arguments sha256 = ..."
    )
    
    http_archive(
        name = "aspect_rules_js",
        sha256 = "76a04ef2120ee00231d85d1ff012ede23963733339ad8db81f590791a031f643",
        strip_prefix = "rules_js-1.34.1",
        url = "https://github.com/aspect-build/rules_js/releases/download/v1.34.1/rules_js-v1.34.1.tar.gz",
        remote_patches = {
            "https://patch-diff.githubusercontent.com/raw/aspect-build/rules_js/pull/1377.patch": "", 
        },
        remote_patch_strip = 1,
    )

    http_archive(
        name = "aspect_rules_ts",
        sha256 = "bd3e7b17e677d2b8ba1bac3862f0f238ab16edb3e43fb0f0b9308649ea58a2ad",
        strip_prefix = "rules_ts-2.1.0",
        url = "https://github.com/aspect-build/rules_ts/releases/download/v2.1.0/rules_ts-v2.1.0.tar.gz",
    )
    
    http_archive(
        name = "aspect_rules_swc",
        sha256 = "8eb9e42ed166f20cacedfdb22d8d5b31156352eac190fc3347db55603745a2d8",
        strip_prefix = "rules_swc-1.1.0",
        url = "https://github.com/aspect-build/rules_swc/releases/download/v1.1.0/rules_swc-v1.1.0.tar.gz",
    )
    http_archive(
        name = "aspect_rules_jest",
        sha256 = "cae44cf7862b71f30c2ba6df6473bc8021c7a6c92c7d1771a58ebf5c99eb5776",
        strip_prefix = "rules_jest-0.19.6",
        url = "https://github.com/aspect-build/rules_jest/releases/download/v0.19.6/rules_jest-v0.19.6.tar.gz",
    )

    http_archive(
        name = "bazel_skylib",
        sha256 = "cd55a062e763b9349921f0f5db8c3933288dc8ba4f76dd9416aac68acee3cb94",
        urls = [
            "https://mirror.bazel.build/github.com/bazelbuild/bazel-skylib/releases/download/1.5.0/bazel-skylib-1.5.0.tar.gz",
            "https://github.com/bazelbuild/bazel-skylib/releases/download/1.5.0/bazel-skylib-1.5.0.tar.gz",
        ],
    )

    http_archive(
        name = "aspect_bazel_lib",
        sha256 = "4d6010ca5e3bb4d7045b071205afa8db06ec11eb24de3f023d74d77cca765f66",
        strip_prefix = "bazel-lib-1.39.0",
        url = "https://github.com/aspect-build/bazel-lib/releases/download/v1.39.0/bazel-lib-v1.39.0.tar.gz",
    )