load("@bazel_tools//tools/build_defs/repo:http.bzl", "http_archive", "http_file")

def _ducks_deps_impl(_ctx):
    http_archive(
        name = "juce",
        build_file = "@//:third_party/cpp/com/github/juce-framework/JUCE/BUILD.external",
        sha256 = "2e62c172517b7e22b1b1f20650a853223da418e197c4bfe27ade56e849abc3e2",
        strip_prefix = "JUCE-8.0.18-security",
        urls = [
            "https://github.com/juce-framework/JUCE/archive/refs/tags/8.0.18-security.tar.gz",
        ],
    )

    http_archive(
        name = "toml11",
        build_file = "@//:third_party/cpp/com/github/ToruNiina/toml11/BUILD.external",
        sha256 = "815bfe6792aa11a13a133b86e7f0f45edc5d71eb78f5fb6686c49c7f792b9049",
        strip_prefix = "toml11-4.4.0",
        urls = [
            "https://github.com/ToruNiina/toml11/archive/refs/tags/v4.4.0.tar.gz",
        ],
    )

    http_archive(
        name = "libuiohook",
        build_file = "@//:third_party/cpp/com/github/kwhat/libuiohook/BUILD.external",
        sha256 = "194a00477f9c6a31714119e1fe147168f1973bcf869eaa7be9608df80b5a1c35",
        strip_prefix = "libuiohook-1.2.2",
        urls = [
            "https://github.com/kwhat/libuiohook/archive/refs/tags/1.2.2.tar.gz",
        ],
    )

    http_archive(
        name = "node_addon_api",
        build_file = "@//:third_party/cpp/com/github/nodejs/node-addon-api/BUILD.external",
        sha256 = "762e7b50e05b21017776add0811b8bca184276332a7716ad631fea6d3421e269",
        strip_prefix = "node-addon-api-8.9.2",
        urls = [
            "https://github.com/nodejs/node-addon-api/archive/refs/tags/v8.9.2.tar.gz",
        ],
    )

    http_archive(
        name = "node_api_headers",
        build_file = "@//:third_party/cpp/com/github/nodejs/node-api-headers/BUILD.external",
        sha256 = "071f773bd10479f865f6828b86fe8232d63e255290d9bbb7a0ec487c57310231",
        strip_prefix = "node-api-headers-1.9.0",
        urls = [
            "https://github.com/nodejs/node-api-headers/archive/refs/tags/v1.9.0.tar.gz",
        ],
    )

    http_archive(
        name = "electron_win_x64",
        build_file = "@//:third_party/javascript/electron/BUILD.external",
        sha256 = "b87b2d6167845ece1d373eb37f5ce49868a07ec90203de44b6bd415d6c673c6d",
        urls = [
            "https://github.com/electron/electron/releases/download/v35.7.5/electron-v35.7.5-win32-x64.zip",
        ],
    )

    http_archive(
        name = "rnnoise",
        build_file = "@//:third_party/cpp/com/github/xiph/rnnoise/BUILD.external",
        sha256 = "90fce4b00b9ff24c08dbfe31b82ffd43bae383d85c5535676d28b0a2b11c0d37",
        strip_prefix = "rnnoise-0.2",
        urls = [
            "https://github.com/xiph/rnnoise/releases/download/v0.2/rnnoise-0.2.tar.gz",
        ],
    )

    http_archive(
        name = "windows_wdk_x64",
        build_file = "@//:third_party/windows_wdk/BUILD.wdk.external",
        sha256 = "c393d03dfb640b5c92f546b32f6770ef68cd3aaf691956e7d66d8e2c28a1b55e",
        type = "zip",
        urls = [
            "https://api.nuget.org/v3-flatcontainer/microsoft.windows.wdk.x64/10.0.26100.6584/microsoft.windows.wdk.x64.10.0.26100.6584.nupkg",
        ],
    )

    http_archive(
        name = "windows_sdk_cpp",
        build_file = "@//:third_party/windows_wdk/BUILD.sdk.external",
        sha256 = "5d31b38205bdd9ac761b4cb39fbbc6b7209b01c11194324afc674d7d119483a0",
        type = "zip",
        urls = [
            "https://api.nuget.org/v3-flatcontainer/microsoft.windows.sdk.cpp/10.0.26100.6584/microsoft.windows.sdk.cpp.10.0.26100.6584.nupkg",
        ],
    )

    # Lazy download (~21.7 GB): only fetched when explicitly running //driver/ducks_vac:setup_test_vm (tags = ["manual"]).
    http_file(
        name = "windows_11_dev_vm",
        downloaded_file_path = "WinDev2407Eval.HyperV.zip",
        sha256 = "b546c32894785dbaac07543d913bde9d6598972f76a440d6b5c00b2e73739684",
        urls = [
            "https://download.microsoft.com/download/c/2/7/c275218e-b8d9-4adc-9344-ac3ee87349c3/WinDev2407Eval.HyperV.zip",
        ],
    )

ducks_deps = module_extension(
    implementation = _ducks_deps_impl,
)
