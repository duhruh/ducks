# load("@bazel_gazelle//:def.bzl", "gazelle")

# # gazelle:prefix github.com/duhruh/ducks
# gazelle(name = "gazelle")



load("@io_bazel_rules_go//go:def.bzl", "go_path")


go_path(
    name = "gopath",
    mode = "archive",
    deps = [
        # Main binaries.
        #
        # For reasons related to reproducibility of the generated
        # files, in order to ensure that :gopath produces only a
        # a single "pure" version of all files, we can only depend
        # on go_library targets here, and not go_binary. Thus the
        # binaries have been factored into a cli package, which is
        # a good practice in any case.
        "//backend/cmd:main",

        # Packages that are not dependencies of the above.
        "//audio/proto/v1/audio:audio_go_proto",
        "//backend/pkg/auth:auth",
        "//backend/pkg/config:config",
        "//backend/pkg/crypto:crypto",
        "//backend/pkg/db:db",
        "//backend/pkg/graph:graph",
        "//backend/pkg/server:server",
        "//backend/pkg:pkg",
        # "//backend/proto/v1:auth_gateway_grpc",
        # "//backend/proto/v1:auth_gateway_grpc_openapi",
        # "//backend/proto/v1:auth_gateway_grpc_pb",
        # "//backend/proto/v1:graph_gateway_grpc",
        # "//backend/proto/v1:graph_gateway_grpc_openapi",
        # "//backend/proto/v1:graph_gateway_grpc_pb",
        "//backend/test:test",

        # "//pkg/sentry/kernel/memevent",
        # "//pkg/tcpip/adapters/gonet",
        # "//pkg/tcpip/faketime",
        # "//pkg/tcpip/link/channel",
        # "//pkg/tcpip/link/ethernet",
        # "//pkg/tcpip/link/muxed",
        # "//pkg/tcpip/link/pipe",
        # "//pkg/tcpip/link/sharedmem",
        # "//pkg/tcpip/link/sharedmem/pipe",
        # "//pkg/tcpip/link/sharedmem/queue",
        # "//pkg/tcpip/link/tun",
        # "//pkg/tcpip/link/waitable",
        # "//pkg/tcpip/sample/tun_tcp_connect",
        # "//pkg/tcpip/sample/tun_tcp_echo",
        # "//pkg/tcpip/transport/tcpconntrack",
    ],
)