load("@io_bazel_rules_go//go:def.bzl", "go_library", "go_test")

go_library(
    name = "email",
    srcs = [
        "firebase_oob.go",
        "resend.go",
        "service.go",
        "templates.go",
    ],
    embedsrcs = glob([
        "templates/*.html",
        "templates/*.png",
    ]),
    importpath = "github.com/duhruh/ducks/backend/pkg/email",
    visibility = ["//visibility:public"],
    deps = [
        "@org_golang_google_api//option:go_default_library",
        "@org_golang_google_api//transport/http:go_default_library",
    ],
)

go_test(
    name = "email_test",
    srcs = ["email_test.go"],
    embed = [":email"],
)

alias(
    name = "preview",
    actual = "//backend/pkg/email/cmd/preview:preview",
    visibility = ["//visibility:public"],
)
