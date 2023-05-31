load("@rules_cc//cc:defs.bzl", "cc_proto_library")
load("@rules_proto//proto:defs.bzl", "proto_library")
load("@com_github_grpc_grpc//bazel:cc_grpc_library.bzl", "cc_grpc_library")

package(
    default_visibility = ["//visibility:public"],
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
