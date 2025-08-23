# load("@bazel_tools//tools/build_defs/repo:http.bzl", "http_archive", "http_file")

# def archives():
#     # Protobuf
#     http_archive(
#         name = "rules_proto",
#         sha256 = "dc3fb206a2cb3441b485eb1e423165b231235a1ea9b031b4433cf7bc1fa460dd",
#         strip_prefix = "rules_proto-5.3.0-21.7",
#         urls = [
#             "https://github.com/bazelbuild/rules_proto/archive/refs/tags/5.3.0-21.7.tar.gz",
#         ],
#     )
#     # GRPC Gateway
#     http_archive(
#         name = "com_github_grpc_ecosystem_grpc_gateway",
#         sha256 = "2e8b7a194ceca433adf3ab0c0fb739c61f497474fa428af436f70f428cfb98a4",
#         strip_prefix = "grpc-gateway-2.18.1",
#         urls = ["https://github.com/grpc-ecosystem/grpc-gateway/archive/refs/tags/v2.18.1.zip"],
#     )
#     http_archive(
#         name = "com_github_bazelbuild_buildtools",
#         sha256 = "05c3c3602d25aeda1e9dbc91d3b66e624c1f9fdadf273e5480b489e744ca7269",
#         strip_prefix = "buildtools-6.4.0",
#     #    latest, as of 2023-11-17
#         urls = ["https://github.com/bazelbuild/buildtools/archive/refs/tags/v6.4.0.tar.gz"],
#     )


#     # GRPC protobuf
#     # http_archive(
#     #     name = "rules_proto_grpc",
#     #     sha256 = "9ba7299c5eb6ec45b6b9a0ceb9916d0ab96789ac8218269322f0124c0c0d24e2",
#     #     strip_prefix = "rules_proto_grpc-4.5.0",
#     #     urls = ["https://github.com/rules-proto-grpc/rules_proto_grpc/releases/download/4.5.0/rules_proto_grpc-4.5.0.tar.gz"],
#     # )

#     # GRPC
#     http_archive(
#         name = "com_github_grpc_grpc",
#         strip_prefix = "grpc-1.52.2",
#         sha256 = "5086b72b285bfeb6feb71a39dc5e8e452a64bf477eb5054d767c164b366b0c52",
#         urls = [
#             "https://github.com/grpc/grpc/archive/refs/tags/v1.52.2.tar.gz",
#         ],
#     )

#     http_archive(
#         name = "googleapis",
#         sha256 = "9d1a930e767c93c825398b8f8692eca3fe353b9aaadedfbcf1fca2282c85df88",
#         strip_prefix = "googleapis-64926d52febbf298cb82a8f472ade4a3969ba922",
#         urls = [
#             "https://github.com/googleapis/googleapis/archive/64926d52febbf298cb82a8f472ade4a3969ba922.zip",
#         ],
#     )

#     # Golang
#     # http_archive(
#     #     name = "io_bazel_rules_go",
#     #     sha256 = "6dc2da7ab4cf5d7bfc7c949776b1b7c733f05e56edc4bcd9022bb249d2e2a996",
#     #     urls = [
#     #         # "https://mirror.bazel.build/github.com/bazelbuild/rules_go/releases/download/v0.39.1/rules_go-v0.39.1.zip",
#     #         "https://github.com/bazelbuild/rules_go/releases/download/v0.39.1/rules_go-v0.39.1.zip",
#     #     ],
#     # )
    
#     # Bazel build file generator supports go
#     # http_archive(
#     #     name = "bazel_gazelle",
#     #     sha256 = "727f3e4edd96ea20c29e8c2ca9e8d2af724d8c7778e7923a854b2c80952bc405",
#     #     urls = [
#     #         "https://mirror.bazel.build/github.com/bazelbuild/bazel-gazelle/releases/download/v0.30.0/bazel-gazelle-v0.30.0.tar.gz",
#     #         "https://github.com/bazelbuild/bazel-gazelle/releases/download/v0.30.0/bazel-gazelle-v0.30.0.tar.gz",
#     #     ],
#     # )

#     # CPP audio deps
#     http_archive(
#         name = "toml11",
#         build_file = "@//:third_party/cpp/com/github/ToruNiina/toml11/BUILD",
#         strip_prefix = "toml11-3.4.0/",
#         sha256 = "bc6d733efd9216af8c119d8ac64a805578c79cc82b813e4d1d880ca128bd154d",
#         url = "https://github.com/ToruNiina/toml11/archive/v3.4.0.tar.gz",
#     )

#     http_archive(
#         name = "cli11",
#         build_file = "@//:third_party/cpp/com/github/CLI11/CLI11/BUILD",
#         strip_prefix = "CLI11-1.9.0/include",
#         url = "https://github.com/CLIUtils/CLI11/archive/v1.9.0.zip",
#     )

#     http_archive(
#         name = "spdlog",
#         build_file = "@//:third_party/cpp/com/github/gabime/spdlog/BUILD",
#         strip_prefix = "spdlog-1.9.2/",
#         sha256 = "6fff9215f5cb81760be4cc16d033526d1080427d236e86d70bb02994f85e3d38",
#         url = "https://github.com/gabime/spdlog/archive/refs/tags/v1.9.2.tar.gz",
#     )

#     http_archive(
#         name = "juce",
#         build_file = "@//:third_party/cpp/com/github/juce-framework/JUCE/BUILD",
#         strip_prefix = "JUCE-7.0.5/",
#         sha256 = "a44a8545858e298c3e72094ea4219c05d5f29bd36473debc7d7a935b398dc57f",
#         url = "https://github.com/juce-framework/JUCE/archive/refs/tags/7.0.5.tar.gz",
#     )

#     http_archive(
#         name = "asio",
#         build_file = "@//:third_party/cpp/net/steinberg/BUILD",
#         strip_prefix = "asiosdk_2.3.3_2019-06-14",
#         url = "https://download.steinberg.net/sdk_downloads/asiosdk_2.3.3_2019-06-14.zip",
#     )

#     native.new_local_repository(
#         name = "vst3_sdk",
#         build_file = "@//:third_party/cpp/steinbergmedia/vst3sdk/BUILD",
#         path = "third_party/cpp/steinbergmedia/vst3sdk",
#     )

#     http_archive(
#         name = "gapic_generator_csharp",
#         strip_prefix = "gapic-generator-csharp-1.4.17",
#         urls = [
#             "https://github.com/googleapis/gapic-generator-csharp/archive/refs/tags/v1.4.17.zip",
#         ],
#     )
    
#     http_archive(
#         name = "hedron_compile_commands",

#         # Replace the commit hash in both places (below) with the latest, rather than using the stale one here.
#         # Even better, set up Renovate and let it do the work for you (see "Suggestion: Updates" in the README).
#         url = "https://github.com/hedronvision/bazel-compile-commands-extractor/archive/3dddf205a1f5cde20faf2444c1757abe0564ff4c.tar.gz",
#         strip_prefix = "bazel-compile-commands-extractor-3dddf205a1f5cde20faf2444c1757abe0564ff4c",
#         sha256 = "3cd0e49f0f4a6d406c1d74b53b7616f5e24f5fd319eafc1bf8eee6e14124d115",
#         # When you first run this tool, it'll recommend a sha256 hash to put here with a message like: "DEBUG: Rule 'hedron_compile_commands' indicated that a canonical reproducible form can be obtained by modifying arguments sha256 = ..."
#     )
    
#     http_archive(
#         name = "aspect_rules_js",
#         sha256 = "76a04ef2120ee00231d85d1ff012ede23963733339ad8db81f590791a031f643",
#         strip_prefix = "rules_js-1.34.1",
#         url = "https://github.com/aspect-build/rules_js/releases/download/v1.34.1/rules_js-v1.34.1.tar.gz",
#         remote_patches = {
#             "https://patch-diff.githubusercontent.com/raw/aspect-build/rules_js/pull/1377.patch": "", 
#         },
#         remote_patch_strip = 1,
#     )

#     http_archive(
#         name = "aspect_rules_ts",
#         sha256 = "bd3e7b17e677d2b8ba1bac3862f0f238ab16edb3e43fb0f0b9308649ea58a2ad",
#         strip_prefix = "rules_ts-2.1.0",
#         url = "https://github.com/aspect-build/rules_ts/releases/download/v2.1.0/rules_ts-v2.1.0.tar.gz",
#     )
    
#     http_archive(
#         name = "aspect_rules_swc",
#         sha256 = "8eb9e42ed166f20cacedfdb22d8d5b31156352eac190fc3347db55603745a2d8",
#         strip_prefix = "rules_swc-1.1.0",
#         url = "https://github.com/aspect-build/rules_swc/releases/download/v1.1.0/rules_swc-v1.1.0.tar.gz",
#     )
#     http_archive(
#         name = "aspect_rules_jest",
#         sha256 = "cae44cf7862b71f30c2ba6df6473bc8021c7a6c92c7d1771a58ebf5c99eb5776",
#         strip_prefix = "rules_jest-0.19.6",
#         url = "https://github.com/aspect-build/rules_jest/releases/download/v0.19.6/rules_jest-v0.19.6.tar.gz",
#     )

#     http_archive(
#         name = "bazel_skylib",
#         sha256 = "cd55a062e763b9349921f0f5db8c3933288dc8ba4f76dd9416aac68acee3cb94",
#         urls = [
#             "https://mirror.bazel.build/github.com/bazelbuild/bazel-skylib/releases/download/1.5.0/bazel-skylib-1.5.0.tar.gz",
#             "https://github.com/bazelbuild/bazel-skylib/releases/download/1.5.0/bazel-skylib-1.5.0.tar.gz",
#         ],
#     )

#     http_archive(
#         name = "aspect_bazel_lib",
#         sha256 = "4d6010ca5e3bb4d7045b071205afa8db06ec11eb24de3f023d74d77cca765f66",
#         strip_prefix = "bazel-lib-1.39.0",
#         url = "https://github.com/aspect-build/bazel-lib/releases/download/v1.39.0/bazel-lib-v1.39.0.tar.gz",
#     )

#     # NODE LIB
#     NODE_VERSION = "19.3.0"
#     http_file(
#         name = "node_lib_win_x86_64",
#         sha256 = "fde595f3ac64db4522d934f4a4b09c6a11406d8e4f431c6b5374aac38041e6cf",
#         url = "https://nodejs.org/download/release/v"+NODE_VERSION+"/win-x64/node.lib",
#     )
    
#     http_archive(
#         name = "node_headers",
#         build_file = "@//:third_party/cpp/org/nodejs/BUILD",
#         strip_prefix = "node-v"+NODE_VERSION+"/",
#         sha256 = "40db0bd09a0e71f4447f15b485fc66715c55453c8e89c3b25872c1fdcd3ac29d",
#         url = "https://nodejs.org/download/release/v"+NODE_VERSION+"/node-v"+NODE_VERSION+"-headers.tar.gz",
#     )

#     # NODE ADDON API
#     http_archive(
#         name = "node_addon_api",
#         build_file = "@//:third_party/cpp/com/github/nodejs/node-addon-api/BUILD",
#         sha256 = "e0cf2ef9bed9965ac8f498b4a7007b9f0002fa022c1ff665f256ab54260d6305",
#         strip_prefix = "node-addon-api-7.0.0/",
#         url = "https://github.com/nodejs/node-addon-api/archive/refs/tags/v7.0.0.tar.gz",
#     )

#     # ELECTRON NODE LIB
#     ELECTRON_VERSION = "28.0.0"
#     http_file(
#         name = "electron_node_lib",
#         sha256 = "f130ddc5224d05a675da321255633297ea5a8d44781f2b091d51269764f0e2c5",
#         url = "https://artifacts.electronjs.org/headers/v"+ELECTRON_VERSION+"/win-x64/node.lib?force_headers_dist=1",
#     )

#     http_archive(
#         name = "electron_node_headers",
#         build_file = "@//:third_party/cpp/org/electronjs/BUILD",
#         sha256 = "01318d1f6f5c2ac35dbaf61b7459d63882e74f9fb72ae5445cc465e706603cd3",
#         strip_prefix = "node_headers/",
#         url = "https://artifacts.electronjs.org/headers/v"+ELECTRON_VERSION+"/node-v"+ELECTRON_VERSION+"-headers.tar.gz?force_headers_dist=1",
#     )

#     # Node gyp
#     http_archive(
#         name = "node_gyp",
#         url = "https://github.com/nodejs/node-gyp/archive/refs/tags/v10.0.1.tar.gz",
#         strip_prefix = "node-gyp-10.0.1/",
#         # sha256 = "1b909f35c0efd4b92bc03738097cc49c6b4fe10cf70a16ee0318ee6135895189",
#         build_file = "@//:third_party/cpp/com/github/nodejs/node-gyp/BUILD",
#     )

#     # Nan
#     http_archive(
#         name = "nan",
#         url = "https://github.com/nodejs/nan/archive/refs/tags/v2.18.0.tar.gz",
#         strip_prefix = "nan-2.18.0/",
#         build_file = "@//:third_party/cpp/com/github/nodejs/nan/BUILD",
#     )