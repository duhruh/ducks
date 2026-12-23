# Ducks Backend

The Ducks backend is a **Go 1.26** service that powers user accounts, JWT authentication, and online sharing/favoriting of audio processor graphs. It serves both a **gRPC** API (`:8080`) and a **grpc-gateway** HTTP/JSON REST API (`:8081`) backed by **PostgreSQL** via GORM v1.31 and `pgx/v5`.

## Architecture

| Path | Responsibility |
| --- | --- |
| `cmd/main.go` | Loads TOML config, opens PostgreSQL via `pgx/v5/stdlib`, binds TCP listeners, and launches gRPC + HTTP servers |
| `proto/v1/auth.proto` | `backend.proto.v1.auth.Auth` service and REST annotations |
| `proto/v1/graph.proto` | `backend.proto.v1.graph.Graph` service (reuses `audio.proto` graph messages) |
| `pkg/auth/` | JWT manager (`golang-jwt/jwt/v5`), unary/stream RBAC auth interceptor, user repository, and gRPC handlers |
| `pkg/graph/` | Graph & favorite repositories and gRPC handlers |
| `pkg/crypto/` | Password hashing via standard `bcrypt` with SQL JSON `Scan`/`Value` support |
| `pkg/models/` | GORM models (`User`, `Graph`, `Favorite`) with `google.golang.org/protobuf` conversions |
| `pkg/server/` | gRPC server setup (`grpc.ChainUnaryInterceptor`, v1 + v1alpha reflection), HTTP gateway with CORS, and TLS loading |
| `pkg/config/` | TOML config parsing (`BurntSushi/toml` v1.6) |
| `pkg/db/` | GORM PostgreSQL connection initialization |

## Configuration (`ducks.toml`)

```toml
[log]
level = "debug"

[jwt]
secret = "change-me-in-production"
expiry = "15m"

[grpc]
address = ":8080"
enable_tls = false

[[grpc.services.auth]]
method = "LoginUser"
roles = ["all"]

[[grpc.services.auth]]
method = "CreateUser"
roles = ["all"]

[[grpc.services.auth]]
method = "GetUser"
roles = ["user"]

[[grpc.services.reflection]]
method = "ServerReflectionInfo"
roles = ["all"]

[gateway]
address = ":8081"
enable_tls = false
backend_address = "127.0.0.1:8080"
# Optional: defaults to /app/api/openapi-spec (logs a warning if absent)
openapi_spec_dir = "/app/api/openapi-spec"

[database]
engine = "postgres"
name = "ducks"
user = "ducks"
password = "secret"
port = 5432
host = "localhost"
ssl_mode = "disable"
timezone = "America/Los_Angeles"
```

### Authentication & RBAC

- Protected RPCs expect an `authorization` metadata/HTTP header containing a JWT signed with `jwt.secret`. Both raw tokens and `Bearer <token>` (case-insensitive) are accepted.
- Method role lists match the full gRPC path names (`/backend.proto.v1.auth.Auth/<Method>`, `/backend.proto.v1.graph.Graph/<Method>`, `/grpc.reflection.v1.ServerReflection/<Method>`, and `/grpc.reflection.v1alpha.ServerReflection/<Method>`).
- Setting `roles = ["all"]` permits unauthenticated access. Empty role lists are denied safely without panicking.

## REST API Overview (via grpc-gateway on `:8081`)

### Auth

| Method | Path | RPC |
| --- | --- | --- |
| `POST` | `/v1/auth` | `LoginUser` |
| `POST` | `/v1/user` | `CreateUser` |
| `GET` | `/v1/user/{user.uuid}` | `GetUser` |
| `PUT` | `/v1/user/{user.uuid}` | `UpdateUser` |
| `DELETE` | `/v1/user` | `DeleteUser` |

### Graphs

| Method | Path | RPC |
| --- | --- | --- |
| `POST` | `/v1/graph` | `CreateGraph` |
| `GET` | `/v1/graph/{graph.uuid}` | `ReadGraph` |
| `PUT` | `/v1/graph/{graph.uuid}` | `UpdateGraph` |
| `DELETE` | `/v1/graph/{graph.uuid}` | `DeleteGraph` |
| `GET` | `/v1/graphs` | `ListGraphs` |
| `POST` | `/v1/graphs/{graph.uuid}/favorite` | `FavoriteGraph` |
| `DELETE` | `/v1/graphs/{graph.uuid}/favorite` | `UnFavoriteGraph` |
| `GET` | `/v1/graphs/favorites` | `ListFavoriteGraphs` |

## Build, Test & Run

From the repository root:

```powershell
# Run all Go backend unit tests
bazel test --test_output=errors //backend/...

# Build the backend binary
bazel build //backend/cmd:main

# Run against a local Postgres instance
.\bazel-bin\backend\cmd\main_\main.exe -config backend\ducks.toml
```

### Local PostgreSQL with Docker Compose

A `docker-compose.yml` is provided in `backend/` to spin up PostgreSQL alongside the service. Note that `backend/Dockerfile` reflects the pre-Bazel Go build layout; for local development with Bazel, you can start just the `db` service (`docker compose -f backend/docker-compose.yml up db`) and run the Bazel-built `main.exe` against it.
