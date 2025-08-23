# # load("@bazel_gazelle//:def.bzl", "gazelle")

# # # gazelle:prefix github.com/duhruh/ducks
# # gazelle(name = "gazelle")



# load("@io_bazel_rules_go//go:def.bzl", "go_path")
# load("@hedron_compile_commands//:refresh_compile_commands.bzl", "refresh_compile_commands")
# # load("@bazel_gazelle//:def.bzl", "gazelle")
# load("@npm//:defs.bzl", "npm_link_all_packages")
# load("@bazel_skylib//rules:common_settings.bzl", "string_flag")

# npm_link_all_packages(name = "node_modules")
# # gazelle:prefix github.com/duhruh/ducks
# # gazelle(name = "gazelle")

# go_path(
#     name = "gopath",
#     # mode = "archive",
#     deps = [
#         # Main binaries.
#         #
#         # For reasons related to reproducibility of the generated
#         # files, in order to ensure that :gopath produces only a
#         # a single "pure" version of all files, we can only depend
#         # on go_library targets here, and not go_binary. Thus the
#         # binaries have been factored into a cli package, which is
#         # a good practice in any case.
#         "//backend/cmd:main",

#         # Packages that are not dependencies of the above.
#         "//audio/proto/v1/audio:audio_go_proto",
#         # "//backend/pkg/auth:auth",
#         # "//backend/pkg/config:config",
#         # "//backend/pkg/crypto:crypto",
#         # "//backend/pkg/db:db",
#         # "//backend/pkg/graph:graph",
#         # "//backend/pkg/server:server",
#         # "//backend/pkg:pkg",
#         "//backend/proto/v1:auth_gateway_grpc",
#         "//backend/proto/v1:graph_gateway_grpc",
#         # "//backend/test:test",
#     ],
# )

# refresh_compile_commands(
#     name = "refresh_compile_commands",
#     exclude_external_sources = True,
#     exclude_headers = "external",
#     targets = {
#         "//audio/ducks:config": "",
#         "//audio/ducks:duck_juce": "",
#         "//audio/ducks:ducks": "",
#         "//audio/ducks:ducks_server": "",
#         "//audio/ducks:editor_thread": "",
#         "//audio/ducks:gain_processor": "",
#         "//audio/ducks:grpc_audio_streamable": "",
#         "//audio/ducks:grpc_audio_streamer": "",
#         "//audio/ducks:grpc_spectrum_analyser_streamer": "",
#         "//audio/ducks:grpc_thread": "",
#         "//audio/ducks:main": "",
#         "//audio/ducks:plugin_window": "",
#         "//audio/ducks:spectrum_analyser_processor": "",
#         "//audio/ducks:spectrum_analyser_slicer": "",
#         "//audio/ducks:utils": "",
#         "//audio/proto/v1/audio:audio_cc_grpc": "", 
#         "//audio/proto/v1/audio:audio_cc_proto": "", 
#     },
# )


# string_flag(
#     name = "node_arch",
#     build_setting_default = "node",
# )

# config_setting(
#     name = "electron",
#     flag_values  = {":node_arch": "electron"},
#     visibility = ["//visibility:public"],
# )

