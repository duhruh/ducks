load("@io_bazel_rules_go//go:def.bzl", "go_library", "go_test")

go_library(
    name = "db",
    srcs = [
        "db.go",
        "firestore.go",
        "interface.go",
    ],
    importpath = "github.com/duhruh/ducks/backend/pkg/db",
    visibility = ["//visibility:public"],
    deps = [
        "//backend/pkg/models:models",
        "@com_github_glebarez_sqlite//:go_default_library",
        "@com_google_cloud_go_firestore//:firestore",
        "@io_gorm_driver_postgres//:go_default_library",
        "@io_gorm_gorm//:go_default_library",
    ],
)

go_test(
    name = "db_test",
    srcs = ["db_test.go"],
    embed = [":db"],
    deps = [
        "//backend/pkg/models:models",
        "@com_github_data_dog_go_sqlmock//:go_default_library",
    ],
)
