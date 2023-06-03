load("@bazel_tools//tools/build_defs/repo:http.bzl", "http_archive")

def grpc_rules():
    http_archive(
        name = "com_github_grpc_ecosystem_grpc_gateway",
        sha256 = "32772458056b867e5a0306d39c34f6b7c6ae6ce009e12e70f03bdb227e8f56d4",
        strip_prefix = "grpc-gateway-2.15.2",
        urls = ["https://github.com/grpc-ecosystem/grpc-gateway/archive/refs/tags/v2.15.2.zip"],
    )

    http_archive(
        name = "rules_proto_grpc",
        sha256 = "928e4205f701b7798ce32f3d2171c1918b363e9a600390a25c876f075f1efc0a",
        strip_prefix = "rules_proto_grpc-4.4.0",
        urls = ["https://github.com/rules-proto-grpc/rules_proto_grpc/releases/download/4.4.0/rules_proto_grpc-4.4.0.tar.gz"],
    )
    
    http_archive(
        name = "com_github_grpc_grpc",
        strip_prefix = "grpc-1.52.2",
        urls = [
            "https://github.com/grpc/grpc/archive/refs/tags/v1.52.2.tar.gz",
        ],
    )