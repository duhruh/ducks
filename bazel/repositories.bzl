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
        build_file = "@//:audio/bazel/toml11/toml11.BUILD",
        strip_prefix = "toml11-3.4.0/",
        url = "https://github.com/ToruNiina/toml11/archive/v3.4.0.tar.gz",
    )

    http_archive(
        name = "cli11",
        build_file = "@//:audio/bazel/cli11/cli11.BUILD",
        strip_prefix = "CLI11-1.9.0/include",
        url = "https://github.com/CLIUtils/CLI11/archive/v1.9.0.zip",
    )

    http_archive(
        name = "spdlog",
        build_file = "@//:audio/bazel/spdlog/spdlog.BUILD",
        strip_prefix = "spdlog-1.9.2/",
        url = "https://github.com/gabime/spdlog/archive/refs/tags/v1.9.2.tar.gz",
    )

    http_archive(
        name = "juce",
        build_file = "@//:audio/bazel/juce/juce.BUILD",
        strip_prefix = "JUCE-7.0.5/",
        url = "https://github.com/juce-framework/JUCE/archive/refs/tags/7.0.5.tar.gz",
    )

    http_archive(
        name = "asio",
        build_file = "@//:audio/bazel/asio/asio.BUILD",
        strip_prefix = "asiosdk_2.3.3_2019-06-14",
        url = "https://download.steinberg.net/sdk_downloads/asiosdk_2.3.3_2019-06-14.zip",
    )

    native.new_local_repository(
        name = "vst3_sdk",
        build_file = "@//:audio/bazel/vst/vst.BUILD",
        path = "third_party/VST3_SDK",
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
        # When you first run this tool, it'll recommend a sha256 hash to put here with a message like: "DEBUG: Rule 'hedron_compile_commands' indicated that a canonical reproducible form can be obtained by modifying arguments sha256 = ..."
    )
    
    http_archive(
        name = "aspect_rules_js",
        sha256 = "0b69e0967f8eb61de60801d6c8654843076bf7ef7512894a692a47f86e84a5c2",
        strip_prefix = "rules_js-1.27.1",
        url = "https://github.com/aspect-build/rules_js/releases/download/v1.27.1/rules_js-v1.27.1.tar.gz",
    )

    http_archive(
        name = "io_bazel_rules_docker",
        sha256 = "b1e80761a8a8243d03ebca8845e9cc1ba6c82ce7c5179ce2b295cd36f7e394bf",
        urls = ["https://github.com/bazelbuild/rules_docker/releases/download/v0.25.0/rules_docker-v0.25.0.tar.gz"],
    )