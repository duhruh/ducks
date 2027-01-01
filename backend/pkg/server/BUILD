load("@io_bazel_rules_go//go:def.bzl", "go_library", "go_test")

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
        "//backend/pkg/email:email",
        "//backend/pkg/graph:graph",
        "//backend/pkg/models:models",
        "//backend/pkg/prefs:prefs",
        "//backend/proto/v1:auth_gateway_grpc",
        "//backend/proto/v1:graph_gateway_grpc",
        "@com_github_google_uuid//:go_default_library",
        "@com_github_grpc_ecosystem_grpc_gateway//runtime",
        "@com_github_rs_cors//:go_default_library",
        "@com_github_sirupsen_logrus//:go_default_library",
        "@org_golang_google_grpc//:go_default_library",
        "@org_golang_google_grpc//credentials:go_default_library",
        "@org_golang_google_grpc//credentials/insecure:go_default_library",
        "@org_golang_google_grpc//peer:go_default_library",
        "@org_golang_google_grpc//reflection:go_default_library",
        "@org_golang_google_protobuf//encoding/protojson:go_default_library",
    ],
)

go_test(
    name = "server_test",
    srcs = [
        "grpc_test.go",
        "http_test.go",
    ],
    embed = [":server"],
    deps = [
        "//backend/pkg/auth:auth",
        "//backend/pkg/config:config",
        "//backend/pkg/email:email",
        "//backend/pkg/graph:graph",
        "//backend/pkg/models:models",
        "//backend/pkg/prefs:prefs",
        "@com_github_google_uuid//:go_default_library",
        "@com_github_grpc_ecosystem_grpc_gateway//runtime",
    ],
)
