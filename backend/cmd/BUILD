load("@io_bazel_rules_go//go:def.bzl", "go_binary")

package(
    default_visibility = ["//visibility:public"],
)

go_binary(
    name = "main",
    srcs = [
        "main.go",
        "seed.go",
    ],
    deps = [
        "//audio/proto/v1/audio:audio_go_proto",
        "//backend/pkg:pkg",
        "//backend/pkg/auth:auth",
        "//backend/pkg/config:config",
        "//backend/pkg/crypto:crypto",
        "//backend/pkg/db:db",
        "//backend/pkg/email:email",
        "//backend/pkg/graph:graph",
        "//backend/pkg/models:models",
        "//backend/pkg/prefs:prefs",
        "//backend/pkg/server:server",
        "@com_github_jackc_pgx_v5//stdlib:go_default_library",
        "@com_github_sirupsen_logrus//:go_default_library",
        "@io_gorm_gorm//:go_default_library",
    ],
)

go_binary(
    name = "main_linux",
    srcs = [
        "main.go",
        "seed.go",
    ],
    goarch = "amd64",
    goos = "linux",
    pure = "on",
    static = "on",
    deps = [
        "//audio/proto/v1/audio:audio_go_proto",
        "//backend/pkg:pkg",
        "//backend/pkg/auth:auth",
        "//backend/pkg/config:config",
        "//backend/pkg/crypto:crypto",
        "//backend/pkg/db:db",
        "//backend/pkg/email:email",
        "//backend/pkg/graph:graph",
        "//backend/pkg/models:models",
        "//backend/pkg/prefs:prefs",
        "//backend/pkg/server:server",
        "@com_github_jackc_pgx_v5//stdlib:go_default_library",
        "@com_github_sirupsen_logrus//:go_default_library",
        "@io_gorm_gorm//:go_default_library",
    ],
)
