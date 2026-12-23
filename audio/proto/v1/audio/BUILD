# load("@io_bazel_rules_go//go:def.bzl", "go_library")
load("@com_google_protobuf//bazel:cc_proto_library.bzl", "cc_proto_library")
load("@com_google_protobuf//bazel:proto_library.bzl", "proto_library")
load("@com_github_grpc_grpc//bazel:cc_grpc_library.bzl", "cc_grpc_library")
load("@rules_proto_grpc_go//:defs.bzl", "go_proto_library")
load("@aspect_rules_js//js:defs.bzl", "js_library")

package(
    default_visibility = ["//visibility:public"],
)

js_library(
    name = "audio_js_dep",
    srcs = ["audio.proto"],
)

cc_proto_library(
    name = "audio_cc_proto",
    visibility = ["//visibility:public"],
    deps = [":audio_proto"],
)

proto_library(
    name = "audio_proto",
    srcs = ["audio.proto"],
)

cc_grpc_library(
    name = "audio_cc_grpc",
    srcs = [":audio_proto"],
    grpc_only = True,
    visibility = ["//visibility:public"],
    deps = [":audio_cc_proto"],
)

go_proto_library(
    name = "audio_go_proto",
    compilers = ["@io_bazel_rules_go//proto:go_grpc"],
    importpath = "github.com/duhruh/ducks/audio/proto/v1/audio",
    protos = [":audio_proto"],
)

# go_library(
#     name = "audio",
#     embed = [":audio_go_proto"],
#     importpath = "github.com/duhruh/ducks/proto/v1/audio",
# )
