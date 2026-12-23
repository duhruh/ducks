load("@io_bazel_rules_go//go:def.bzl", "go_library", "go_test")

go_library(
    name = "models",
    srcs = [
        "favorite.go",
        "graph.go",
        "user.go",
    ],
    importpath = "github.com/duhruh/ducks/backend/pkg/models",
    visibility = ["//visibility:public"],
    deps = [
        "//backend/pkg/crypto:crypto",
        "//audio/proto/v1/audio:audio_go_proto",
        "//backend/proto/v1:graph_gateway_grpc",
        "//backend/proto/v1:auth_gateway_grpc",
        "@com_github_google_uuid//:go_default_library",
        "@io_gorm_gorm//:go_default_library",
        "@org_golang_google_protobuf//proto:go_default_library",
        "@org_golang_google_protobuf//types/known/timestamppb:go_default_library",
    ],
)

go_test(
    name = "models_test",
    srcs = [
        "graph_test.go",
        "user_test.go",
    ],
    embed = [":models"],
    deps = [
        "//audio/proto/v1/audio:audio_go_proto",
        "@com_github_google_uuid//:go_default_library",
        "@io_gorm_gorm//:go_default_library",
    ],
)
