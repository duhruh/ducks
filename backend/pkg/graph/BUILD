load("@io_bazel_rules_go//go:def.bzl", "go_library", "go_test")

go_library(
    name = "graph",
    srcs = [
        "favorite_repository.go",
        "firestore_favorite_repository.go",
        "firestore_graph_repository.go",
        "graph_repository.go",
        "server.go",
    ],
    importpath = "github.com/duhruh/ducks/backend/pkg/graph",
    visibility = ["//visibility:public"],
    deps = [
        "//audio/proto/v1/audio:audio_go_proto",
        "//backend/pkg/db:db",
        "//backend/pkg/models:models",
        "//backend/pkg/auth:auth",
        "//backend/proto/v1:graph_gateway_grpc",
        "@com_github_google_uuid//:go_default_library",
        "@com_google_cloud_go_firestore//:firestore",
        "@io_gorm_gorm//:go_default_library",
        "@org_golang_google_api//iterator:iterator",
        "@org_golang_google_grpc//codes:go_default_library",
        "@org_golang_google_grpc//status:go_default_library",
        "@org_golang_google_protobuf//proto:go_default_library",
    ],
)

go_test(
    name = "graph_test",
    srcs = [
        "favorite_repository_test.go",
        "firestore_favorite_repository_test.go",
        "firestore_graph_repository_test.go",
        "graph_repository_test.go",
        "server_test.go",
    ],
    embed = [":graph"],
    deps = [
        "//audio/proto/v1/audio:audio_go_proto",
        "//backend/test:test",
        "@com_github_brianvoe_gofakeit_v6//:go_default_library",
        "@com_github_data_dog_go_sqlmock//:go_default_library",
        "@com_github_google_go_cmp//cmp:go_default_library",
        "@com_github_google_go_cmp//cmp/cmpopts:go_default_library",
        "@com_github_google_uuid//:go_default_library",
        "@io_gorm_driver_postgres//:go_default_library",
        "@io_gorm_gorm//:go_default_library",
        "@org_golang_google_protobuf//testing/protocmp:go_default_library",
    ],
)
