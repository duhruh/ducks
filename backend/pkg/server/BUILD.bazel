load("@io_bazel_rules_go//go:def.bzl", "go_library")

go_library(
    name = "server",
    srcs = [
        "grpc.go",
        "http.go",
        "tls.go",
        "types.go",
    ],
    importpath = "github.com/duhruh/ducks/backend/pkg/server",
    visibility = ["//visibility:public"],
    deps = [
         "//backend/pkg/auth:auth",
        "//backend/pkg/config:config",
        "//backend/proto/v1:graph_gateway_grpc",
        "//backend/proto/v1:auth_gateway_grpc",
        "@com_github_grpc_ecosystem_go_grpc_middleware//:go_default_library",
        "@com_github_grpc_ecosystem_grpc_gateway_v2//runtime:go_default_library",
        "@com_github_rs_cors//:go_default_library",
        "@com_github_sirupsen_logrus//:go_default_library",
        "@org_golang_google_grpc//:go_default_library",
        "@org_golang_google_grpc//credentials:go_default_library",
        "@org_golang_google_grpc//peer:go_default_library",
        "@org_golang_google_grpc//reflection:go_default_library",
    ],
)
