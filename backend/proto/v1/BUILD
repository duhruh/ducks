load("@rules_proto//proto:defs.bzl", "proto_library")
load("@rules_proto_grpc_grpc_gateway//:defs.bzl", "gateway_openapiv2_compile" ,"gateway_grpc_compile")
load("@io_bazel_rules_go//go:def.bzl", "go_library")

package(
    default_visibility = ["//visibility:public"],
)

proto_library(
    name = "auth_proto",
    srcs = ["auth.proto"],
    deps = [
        "@com_google_protobuf//:timestamp_proto",
        "@googleapis//google/api:annotations_proto",
        "@com_github_grpc_ecosystem_grpc_gateway//protoc-gen-openapiv2/options:options_proto"
    ],
)

proto_library(
    name = "graph_proto",
    srcs = ["graph.proto"],
    deps = [
        "//audio/proto/v1/audio:audio_proto",
        "@com_google_protobuf//:timestamp_proto",
        "@googleapis//google/api:annotations_proto",
        "@com_github_grpc_ecosystem_grpc_gateway//protoc-gen-openapiv2/options:options_proto"
    ],
)

gateway_openapiv2_compile(
    name = "graph_gateway_grpc_openapi",
    protos = [":graph_proto"],
)

gateway_grpc_compile(
    name = "graph_gateway_compile", 
    protos = [":graph_proto"],
)

GATEWAY_DEPS = [
    "@org_golang_google_grpc//:go_default_library",
    "@org_golang_google_grpc//codes:go_default_library",
    "@org_golang_google_grpc//metadata:go_default_library",
    "@org_golang_google_grpc//status:go_default_library",
    "@org_golang_google_grpc//grpclog:go_default_library",
    "@org_golang_google_protobuf//proto:go_default_library",
    "@org_golang_google_protobuf//reflect/protoreflect:go_default_library",
    "@org_golang_google_protobuf//runtime/protoimpl:go_default_library",
    "@org_golang_google_protobuf//types/known/timestamppb:go_default_library",
    # "@org_golang_google_genproto//googleapis/api/annotations:go_default_library",
    "@org_golang_google_genproto_googleapis_api//annotations:go_default_library",
    "@com_github_grpc_ecosystem_grpc_gateway_v2//runtime:go_default_library",
    "@com_github_grpc_ecosystem_grpc_gateway_v2//utilities:go_default_library",
    "@com_github_grpc_ecosystem_grpc_gateway//protoc-gen-openapiv2/options:options",
]

go_library(
    name = "graph_gateway_grpc",
    importpath = "github.com/duhruh/ducks/backend/proto/v1/graph",
    srcs = [":graph_gateway_compile"],
     deps = ["//audio/proto/v1/audio:audio_go_proto"] + GATEWAY_DEPS,
)

gateway_grpc_compile(
    name = "auth_gateway_compile", 
    protos = [":auth_proto"],
)

go_library(
    name = "auth_gateway_grpc",
    importpath = "github.com/duhruh/ducks/backend/proto/v1/auth",
    srcs = [":auth_gateway_compile"],
     deps = GATEWAY_DEPS,
)

gateway_openapiv2_compile(
    name = "auth_gateway_grpc_openapi",
    protos = [":auth_proto"],
)
# https://github.com/grpc-ecosystem/grpc-gateway
#https://github.com/rules-proto-grpc/rules_proto_grpc/blob/master/go/repositories.bzl
#https://rules-proto-grpc.com/en/latest/lang/go.html#go-grpc-library
#https://github.com/bazelbuild/rules_go#protobuf-and-grpc