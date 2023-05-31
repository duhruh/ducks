load("@bazel_tools//tools/build_defs/repo:http.bzl", "http_archive")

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

# rules_proto defines abstract rules for building Protocol Buffers.
http_archive(
    name = "rules_proto",
    sha256 = "dc3fb206a2cb3441b485eb1e423165b231235a1ea9b031b4433cf7bc1fa460dd",
    strip_prefix = "rules_proto-5.3.0-21.7",
    urls = [
        "https://github.com/bazelbuild/rules_proto/archive/refs/tags/5.3.0-21.7.tar.gz",
    ],
)

load("@rules_proto//proto:repositories.bzl", "rules_proto_dependencies", "rules_proto_toolchains")

rules_proto_dependencies()

rules_proto_toolchains()

# https://github.com/grpc/grpc/tree/master/src/cpp#bazel
http_archive(
    name = "com_github_grpc_grpc",
    strip_prefix = "grpc-1.52.2",
    urls = [
        "https://github.com/grpc/grpc/archive/refs/tags/v1.52.2.tar.gz",
    ],
)

load("@com_github_grpc_grpc//bazel:grpc_deps.bzl", "grpc_deps")

grpc_deps()

load("@com_github_grpc_grpc//bazel:grpc_extra_deps.bzl", "grpc_extra_deps")

grpc_extra_deps()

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

new_local_repository(
    name = "vst3_sdk",
    build_file = "@//:audio/bazel/vst/vst.BUILD",
    path = "third_party/VST3_SDK",
)

# # https://github.com/grailbio/bazel-compilation-database
# http_archive(
#     name = "com_grail_bazel_compdb",
#     strip_prefix = "bazel-compilation-database-0.5.2",
#     urls = ["https://github.com/grailbio/bazel-compilation-database/archive/0.5.2.tar.gz"],
# )

# load("@com_grail_bazel_compdb//:deps.bzl", "bazel_compdb_deps")

# bazel_compdb_deps()


# Hedron's Compile Commands Extractor for Bazel
# https://github.com/hedronvision/bazel-compile-commands-extractor
http_archive(
    name = "hedron_compile_commands",

    # Replace the commit hash in both places (below) with the latest, rather than using the stale one here.
    # Even better, set up Renovate and let it do the work for you (see "Suggestion: Updates" in the README).
    url = "https://github.com/hedronvision/bazel-compile-commands-extractor/archive/3dddf205a1f5cde20faf2444c1757abe0564ff4c.tar.gz",
    strip_prefix = "bazel-compile-commands-extractor-3dddf205a1f5cde20faf2444c1757abe0564ff4c",
    # When you first run this tool, it'll recommend a sha256 hash to put here with a message like: "DEBUG: Rule 'hedron_compile_commands' indicated that a canonical reproducible form can be obtained by modifying arguments sha256 = ..."
)
load("@hedron_compile_commands//:workspace_setup.bzl", "hedron_compile_commands_setup")
hedron_compile_commands_setup()

http_archive(
    name = "io_bazel_rules_go",
    sha256 = "6b65cb7917b4d1709f9410ffe00ecf3e160edf674b78c54a894471320862184f",
    urls = [
        "https://mirror.bazel.build/github.com/bazelbuild/rules_go/releases/download/v0.39.0/rules_go-v0.39.0.zip",
        "https://github.com/bazelbuild/rules_go/releases/download/v0.39.0/rules_go-v0.39.0.zip",
    ],
)

load("@io_bazel_rules_go//go:deps.bzl", "go_register_toolchains", "go_rules_dependencies")

go_rules_dependencies()

go_register_toolchains(version = "1.19.3")