load("@io_bazel_rules_go//go:def.bzl", "go_library")

go_library(
    name = "test",
    srcs = ["test.go"],
    importpath = "github.com/duhruh/ducks/backend/test",
    visibility = ["//visibility:public"],
    deps = [
        "@com_github_data_dog_go_sqlmock//:go_default_library",
        "@io_gorm_driver_postgres//:go_default_library",
        "@io_gorm_gorm//:go_default_library",
    ],
)


filegroup(
    name = "test_data",
     visibility = ["//visibility:public"],
    srcs = [
        "data/config.toml",
    ]
)