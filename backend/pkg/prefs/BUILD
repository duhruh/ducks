load("@io_bazel_rules_go//go:def.bzl", "go_library", "go_test")

go_library(
    name = "prefs",
    srcs = ["store.go"],
    importpath = "github.com/duhruh/ducks/backend/pkg/prefs",
    visibility = ["//visibility:public"],
    deps = [
        "@com_github_google_uuid//:go_default_library",
        "@com_google_cloud_go_firestore//:firestore",
        "@org_golang_google_grpc//codes:go_default_library",
        "@org_golang_google_grpc//status:go_default_library",
    ],
)

go_test(
    name = "prefs_test",
    srcs = ["store_test.go"],
    embed = [":prefs"],
    deps = [
        "@com_github_google_uuid//:go_default_library",
    ],
)
