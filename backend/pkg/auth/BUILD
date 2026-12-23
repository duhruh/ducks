load("@io_bazel_rules_go//go:def.bzl", "go_library", "go_test")

# load("@io_bazel_rules_go//go:def.bzl", "go_library")
# load("@bazel_gazelle//:deps.bzl", "go_repository")

# go_library(
#     name = "auth",
#     srcs = ["context.go"],
#     importpath = "github.com/duhruh/ducks/pkg/auth",
#     visibility = ["//visibility:public"],
#     deps = [":com_github_google_uuid", ":org_golang_google_grpc"],
# )

# # go_test(
#     name = "roll_test",
#     srcs = ["roll_dice_test.go"],
#     embed = [":roll"],
# )

# Download using "go mod download"
# go_repository(
#     name = "com_github_google_uuid",
#     importpath = "github.com/google/uuid",
#     version = "v1.3.0",
# )

# go_repository(
#     name = "org_golang_google_grpc",
#     importpath = "google.golang.org/grpc",
#     version = "v1.41.0",
# )

go_library(
    name = "auth",
    srcs = [
        "context.go",
        "interceptor.go",
        "jwt.go",
        "repository.go",
        "role_permissions.go",
        "server.go",
    ],
    importpath = "github.com/duhruh/ducks/backend/pkg/auth",
    visibility = ["//visibility:public"],
    deps = [
        "//backend/pkg/db:db",
        "//backend/pkg/crypto:crypto",
        "//backend/pkg/models:models",
        "//backend/proto/v1:auth_gateway_grpc",
        "@com_github_golang_jwt_jwt_v5//:go_default_library",
        "@com_github_google_uuid//:go_default_library",
        "@com_github_sirupsen_logrus//:go_default_library",
        "@org_golang_google_grpc//:go_default_library",
        "@org_golang_google_grpc//codes:go_default_library",
        "@org_golang_google_grpc//metadata:go_default_library",
        "@org_golang_google_grpc//status:go_default_library",
    ],
)

go_test(
    name = "auth_test",
    srcs = [
        "context_test.go",
        "interceptor_test.go",
        "jwt_test.go",
        "repository_test.go",
        "server_test.go",
    ],
    embed = [":auth"],
    deps = [
        "@com_github_brianvoe_gofakeit_v6//:go_default_library",
        "@com_github_data_dog_go_sqlmock//:go_default_library",
        "@com_github_google_go_cmp//cmp:go_default_library",
        "@com_github_google_go_cmp//cmp/cmpopts:go_default_library",
        "@com_github_google_uuid//:go_default_library",
        "@com_github_sirupsen_logrus//:go_default_library",
        "@io_gorm_driver_postgres//:go_default_library",
        "@io_gorm_gorm//:go_default_library",
        "@org_golang_google_grpc//:go_default_library",
        "@org_golang_google_grpc//metadata:go_default_library",
        "@org_golang_google_protobuf//testing/protocmp:go_default_library",
    ],
)
