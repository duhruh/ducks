# load("@bazel_gazelle//:deps.bzl", "rulegen_go_deps.module")

# def go_deps():
#     rulegen_go_deps.module(
#         name = "com_github_google_uuid",
#         path = "github.com/google/uuid",
#         version = "v1.3.0",
#         sum = "h1:t6JiXgmwXMjEs8VusXIJk2BXHsn+wx8BZdTaoZ5fu7I="
#     )

#     rulegen_go_deps.module(
#         name = "org_golang_google_grpc",
#         path = "google.golang.org/grpc",
#         build_file_proto_mode = "disable",
#         version = "v1.41.0",
#         sum = "h1:f+PlOh7QV4iIJkPrx5NQ7qaNGFQ3OTse67yaDHfju4E=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_golang_jwt_jwt",
#         path = "github.com/golang-jwt/jwt",
#         version = "v3.2.2+incompatible",
#         sum = "h1:IfV12K8xAKAnZqdXVzCZ+TOjboZ2keLg81eXfW3O+oY=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_sirupsen_logrus",
#         path = "github.com/sirupsen/logrus",
#         version = "v1.8.1",
#         sum = "h1:dJKuHgqk1NNQlqoA6BTlM1Wf9DOH3NBjQyu0h9+AZZE=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_burntsushi_toml",
#         path = "github.com/BurntSushi/toml",
#         version = "v0.3.1",
#         sum = "h1:WXkYYl6Yr3qBf1K79EBnL4mak0OimBfB0XUf9Vl28OQ=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_data_dog_go_sqlmock",
#         path = "github.com/DATA-DOG/go-sqlmock",
#         version = "v1.5.0",
#         sum = "h1:Shsta01QNfFxHCfpW6YH2STWB0MudeXXEWMr20OEh60=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_brianvoe_gofakeit_v6",
#         path = "github.com/brianvoe/gofakeit/v6",
#         version = "v6.11.0",
#         sum = "h1:x2hIOLhySC+CLBorb7Uy9ITlNGYdXT9hugK+k9YyQLc=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_golang_protobuf",
#         path = "github.com/golang/protobuf",
#         version = "v1.5.2",
#         sum = "h1:ROPKBNFfQgOUMifHyP+KYbvpjbdoFNs+aK7DXlji0Tw=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_google_go_cmp",
#         path = "github.com/google/go-cmp",
#         version = "v0.5.6",
#         sum = "h1:BKbKCqvP6I+rmFHt06ZmyQtvB8xAkWdhFyr0ZUNZcxQ=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_grpc_ecosystem_go_grpc_middleware",
#         path = "github.com/grpc-ecosystem/go-grpc-middleware",
#         version = "v1.3.0",
#         sum = "h1:+9834+KizmvFV7pXQGSXQTsaWhq2GjuNUt0aUU0YBYw=",
#     )

#     # rulegen_go_deps.module(
#     #     name = "com_github_grpc_ecosystem_grpc_gateway_v2",
#     #     path = "github.com/grpc-ecosystem/grpc-gateway/v2",
#     #     version = "v2.6.0",
#     #     sum = "h1:rgxjzoDmDXw5q8HONgyHhBas4to0/XWRo/gPpJhsUNQ=",
#     # )

#     rulegen_go_deps.module(
#         name = "com_github_ghodss_yaml",
#         path = "github.com/ghodss/yaml",
#         commit = "d8423dcdf3440d0a5baffc6f90a11e4128545620",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_lib_pq",
#         path = "github.com/lib/pq",
#         version = "v1.10.2",
#         sum = "h1:AqzbZs4ZoCBp+GtejcpCpcxM3zlSMx29dXbUSeVtJb8=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_rs_cors",
#         path = "github.com/rs/cors",
#         version = "v1.8.0",
#         sum = "h1:P2KMzcFwrPoSjkF1WLRPsp3UMLyql8L4v9hQpVeK5so=",
#     )

#     rulegen_go_deps.module(
#         name = "org_golang_x_crypto",
#         path = "golang.org/x/crypto",
#         version = "v0.0.0-20210921155107-089bfa567519",
#         sum = "h1:7I4JAnoQBe7ZtJcBaYHi5UtiO8tQHbUSXxL+pnGRANg=",
#     )

#     rulegen_go_deps.module(
#         name = "org_golang_google_genproto",
#         path = "google.golang.org/genproto",
#         version = "v0.0.0-20210903162649-d08c68adba83",
#         sum = "h1:3V2dxSZpz4zozWWUq36vUxXEKnSYitEH2LdsAx+RUmg=",
#     )

#     rulegen_go_deps.module(
#         name = "org_golang_google_protobuf",
#         path = "google.golang.org/protobuf",
#         version = "v1.27.1",
#         sum = "h1:SnqbnDw1V7RiZcXPx5MEeqPv2s79L9i7BJUlG/+RurQ=",
#     )

#     rulegen_go_deps.module(
#         name = "io_gorm_driver_postgres",
#         path = "gorm.io/driver/postgres",
#         version = "v1.2.0",
#         sum = "h1:2k0EYyqii7sfWVM7yomw6a82Jt5wjuQUpWmD6fI9fGI=",
#     )

#     rulegen_go_deps.module(
#         name = "io_gorm_gorm",
#         path = "gorm.io/gorm",
#         version = "v1.21.16",
#         sum = "h1:YBIQLtP5PLfZQz59qfrq7xbrK7KWQ+JsXXCH/THlMqs=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_jinzhu_now",
#         path = "github.com/jinzhu/now",
#         version = "v1.1.2",
#         sum = "h1:eVKgfIdy9b6zbWBMgFpfDPoAMifwSZagU9HmEU6zgiI=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_jinzhu_inflection",
#         path = "github.com/jinzhu/inflection",
#         version = "v1.0.0",
#         sum = "h1:K317FqzuhWc8YvSVlFMCCUb36O/S9MCKRDI7QkRKD/E=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_jackc_pgx_v4",
#         path = "github.com/jackc/pgx/v4",
#         version = "v4.13.0",
#         sum = "h1:JCjhT5vmhMAf/YwBHLvrBn4OGdIQBiFG6ym8Zmdx570=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_jackc_pgtype",
#         path = "github.com/jackc/pgtype",
#         version = "v1.8.1",
#         sum = "h1:9k0IXtdJXHJbyAWQgbWr1lU+MEhPXZz6RIXxfR5oxXs=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_jackc_pgconn",
#         path = "github.com/jackc/pgconn",
#         version = "v1.10.0",
#         sum = "h1:4EYhlDVEMsJ30nNj0mmgwIUXoq7e9sMJrVC2ED6QlCU=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_jackc_pgproto3_v2",
#         path = "github.com/jackc/pgproto3/v2",
#         version = "v2.1.1",
#         sum = "h1:7PQ/4gLoqnl87ZxL7xjO0DR5gYuviDCZxQJsUlFW1eI=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_jackc_pgio",
#         path = "github.com/jackc/pgio",
#         version = "v1.0.0",
#         sum = "h1:g12B9UwVnzGhueNavwioyEEpAmqMe1E/BN9ES+8ovkE=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_jackc_chunkreader_v2",
#         path = "github.com/jackc/chunkreader/v2",
#         version = "v2.0.1",
#         sum = "h1:i+RDz65UE+mmpjTfyz0MoVTnzeYxroil2G82ki7MGG8=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_jackc_pgpassfile",
#         path = "github.com/jackc/pgpassfile",
#         version = "v1.0.0",
#         sum = "h1:/6Hmqy13Ss2zCq62VdNG8tM1wchn8zjSGOBJ6icpsIM=",
#     )

#     rulegen_go_deps.module(
#         name = "com_github_jackc_pgservicefile",
#         path = "github.com/jackc/pgservicefile",
#         version = "v0.0.0-20200714003250-2b9c44734f2b",
#         sum = "h1:C8S2+VttkHFdOOCXJe+YGfa4vHYwlt4Zx+IVXQ97jYg=",
#     )