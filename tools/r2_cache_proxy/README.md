# Cloudflare R2 Bazel Remote Cache Proxy (`//tools/r2_cache_proxy`)

Zero-dependency first-party Node.js HTTP proxy (`r2_cache_proxy.mjs`) that bridges Bazel's `--remote_cache` HTTP REST protocol (`GET`, `HEAD`, and `PUT` on `/ac/<sha256>` and `/cas/<sha256>`) to Cloudflare R2 using AWS Signature Version 4 (SigV4).

## Operating Modes

- **Standalone daemon**: starts the local HTTP listener until `SIGINT`/`SIGTERM`, then logs cache statistics (`stats: ...`) and closes cleanly.
- **Wrapper mode** (`-- <command> [args...]`): starts the proxy, runs the wrapped command with inherited stdio, forwards `SIGINT`/`SIGTERM`, logs cache statistics, and shuts down. If `R2_ACCESS_KEY_ID` or `R2_SECRET_ACCESS_KEY` is unset, it prints a notice and executes the wrapped command directly without remote caching.

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `R2_ENDPOINT` | — | Cloudflare R2 S3-compatible endpoint URL. |
| `R2_ACCESS_KEY_ID` | — | R2 S3 API access key ID. |
| `R2_SECRET_ACCESS_KEY` | — | R2 S3 API secret access key. |
| `R2_BUCKET` | `ducks-bazel-cache` | Target R2 bucket name. |
| `R2_REGION` | `auto` | SigV4 signing region. |
| `R2_PROXY_HOST` | `127.0.0.1` | Local HTTP bind address. |
| `R2_PROXY_PORT` | `9092` | Local HTTP bind port. |
| `R2_READ_ONLY` | `false` | When set to `1`, `true`, or `yes`, disables cache uploads (`PUT`) for read-only CI runs. |

## Bazel Targets & Commands

```powershell
# Run in wrapper mode around a Bazel command
bazel run //tools/r2_cache_proxy:r2_cache_proxy -- bazel test --remote_cache=http://127.0.0.1:9092 //tools:version_sync_test

# Run unit tests
bazel test --test_output=errors //tools/r2_cache_proxy:r2_cache_proxy_test
```
