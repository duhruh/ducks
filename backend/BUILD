load("@rules_oci//oci:defs.bzl", "oci_image", "oci_push")
load("@rules_pkg//pkg:tar.bzl", "pkg_tar")

exports_files(
    [
        "ducks.cloudrun.toml",
        "ducks.dev.toml",
    ],
    visibility = ["//visibility:public"],
)

pkg_tar(
    name = "binary_layer",
    srcs = ["//backend/cmd:main_linux"],
    mode = "0755",
    package_dir = "/app",
)

pkg_tar(
    name = "config_layer",
    srcs = ["ducks.cloudrun.toml"],
    mode = "0644",
    package_dir = "/app",
)

oci_image(
    name = "image",
    base = "@distroless_static_linux_amd64",
    entrypoint = [
        "/app/main_linux",
        "-config",
        "/app/ducks.cloudrun.toml",
    ],
    exposed_ports = ["8080/tcp"],
    target_compatible_with = ["@platforms//os:linux"],
    tars = [
        ":binary_layer",
        ":config_layer",
    ],
    visibility = ["//visibility:public"],
)

oci_push(
    name = "push",
    image = ":image",
    repository = "us-central1-docker.pkg.dev/ducks-prod/ducks/backend",
    tags = ["manual"],
    target_compatible_with = ["@platforms//os:linux"],
    visibility = ["//visibility:public"],
)
