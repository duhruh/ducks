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
        name = "asio",
        build_file = "@//:third_party/cpp/net/steinberg/BUILD.external",
        sha256 = "ef5c3d2d6ce0ee83adfd90dad9fc1c77a7e0e82e46218312ff610919503d8da6",
        strip_prefix = "ASIOSDK",
        urls = [
            "https://download.steinberg.net/sdk_downloads/ASIO-SDK_2.3.5_2026-12-10.zip",
        ],
    )

    http_archive(
        name = "portaudio",
        build_file = "@//:third_party/cpp/com/github/PortAudio/portaudio/BUILD.external",
        patch_args = ["-p1"],
        patches = ["@//:third_party/cpp/com/github/PortAudio/portaudio/asio_235.patch"],
        sha256 = "5af29ba58bbdbb7bbcefaaecc77ec8fc413f0db6f4c4e286c40c3e1b83174fa0",
        strip_prefix = "portaudio-19.7.0",
        urls = [
            "https://github.com/PortAudio/portaudio/archive/refs/tags/v19.7.0.tar.gz",
        ],
    )

    http_archive(
        name = "vst3_base",
        add_prefix = "base",
        build_file = "@//:third_party/cpp/com/github/steinbergmedia/vst3_base/BUILD.external",
        sha256 = "3ac62b2e271b87863ce50399b40549c204fc21065134247f87d8b84381692ced",
        strip_prefix = "vst3_base-3.8.1_build_84",
        urls = [
            "https://github.com/steinbergmedia/vst3_base/archive/refs/tags/v3.8.1_build_84.tar.gz",
        ],
    )

    http_archive(
        name = "vst3_pluginterfaces",
        add_prefix = "pluginterfaces",
        build_file = "@//:third_party/cpp/com/github/steinbergmedia/vst3_pluginterfaces/BUILD.external",
        sha256 = "19e88e225b6ecb4a3c429d3ff2fd511be9c6c8b8b1c7e86b05949b45c0553e2d",
        strip_prefix = "vst3_pluginterfaces-3.8.1_build_84",
        urls = [
            "https://github.com/steinbergmedia/vst3_pluginterfaces/archive/refs/tags/v3.8.1_build_84.tar.gz",
        ],
    )

    http_archive(
        name = "vst3_public_sdk",
        add_prefix = "public.sdk",
        build_file = "@//:third_party/cpp/com/github/steinbergmedia/vst3_public_sdk/BUILD.external",
        sha256 = "f683db0c831dd6603a1bb8c7747a6e1dd223ac3423e288b08c5706cf30b76ae8",
        strip_prefix = "vst3_public_sdk-3.8.1_build_84",
        urls = [
            "https://github.com/steinbergmedia/vst3_public_sdk/archive/refs/tags/v3.8.1_build_84.tar.gz",
        ],
    )

    http_archive(
        name = "pocketfft",
        build_file = "@//:third_party/cpp/com/github/mreineck/pocketfft/BUILD.external",
        sha256 = "32c7add122bd69bfa6d748e324a6fd4c011742c2b79cc07cb7ac27c3d8ae2e16",
        strip_prefix = "pocketfft-2b80f5e8f323e5c5f5aa8f4f579265d9c364728d",
        urls = [
            "https://github.com/mreineck/pocketfft/archive/2b80f5e8f323e5c5f5aa8f4f579265d9c364728d.tar.gz",
        ],
    )

    http_archive(
        name = "dr_libs",
        build_file = "@//:third_party/cpp/com/github/mackron/dr_libs/BUILD.external",
        sha256 = "3b985f8c14fd34718ba209f8df265f49bdbd0800e51b6fec559e4ecfd98d2261",
        strip_prefix = "dr_libs-dfbebc36e7a17a0f9511798c1bd77d96f0e74413",
        urls = [
            "https://github.com/mackron/dr_libs/archive/dfbebc36e7a17a0f9511798c1bd77d96f0e74413.tar.gz",
        ],
    )

    http_archive(
        name = "stb",
        build_file = "@//:third_party/cpp/com/github/nothings/stb/BUILD.external",
        sha256 = "53acae7521c3456309e5ca44a738819040e2c458b1a8e808d2950abbea5e146c",
        strip_prefix = "stb-21866938dc8288aec83f31bb02e655a0d3847cd7",
        urls = [
            "https://github.com/nothings/stb/archive/21866938dc8288aec83f31bb02e655a0d3847cd7.tar.gz",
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

    http_archive(
        name = "terraform_windows_amd64",
        build_file = "@//:third_party/terraform/BUILD.win.external",
        sha256 = "4e1dc85419dda723f2bb3afdf63a0d282a2de858588d56dd57d2e4e4c4c83f2b",
        urls = [
            "https://releases.hashicorp.com/terraform/1.11.4/terraform_1.11.4_windows_amd64.zip",
        ],
    )

    http_archive(
        name = "terraform_linux_amd64",
        build_file = "@//:third_party/terraform/BUILD.linux.external",
        sha256 = "1ce994251c00281d6845f0f268637ba50c0005657eb3cf096b92f753b42ef4dc",
        urls = [
            "https://releases.hashicorp.com/terraform/1.11.4/terraform_1.11.4_linux_amd64.zip",
        ],
    )

ducks_deps = module_extension(
    implementation = _ducks_deps_impl,
)
