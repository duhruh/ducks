# Ducks Repository Rules

## 1. Everything Must Live in Bazel

- Every build, test, container image, Terraform operation, helper script, and automation tool MUST be declared and invoked as a first-class Bazel target (`go_binary`, `cc_binary`, `py_binary`/`py_test`, `native_js_binary`, `oci_image`/`oci_push`, `terraform_workspace`, etc.).
- Never add standalone one-off scripts (`.py`, `.sh`, `.ps1`, `.mjs`, `.bat`) intended to be run directly outside Bazel.
- If Terraform `local-exec`, release automation, or another rule needs a helper script, declare it as a Bazel binary target, cover it with a Bazel test target where practical, and pass the Bazel-built executable into the caller via `tools` / runfiles rather than invoking raw source files.
- Always invoke builds, tests, and repo tools through `bazel` / `bazelisk` targets (for example: `bazel test //backend/... //audio/... //ui/... //infra/...`, `bazel run //tools:bump_version -- <patch|minor|major|X.Y.Z>`, `bazel run //infra:validate`).

## 2. Infrastructure & Production Deploys Go Through GitHub Actions

- Do NOT run `bazel run //infra:apply` or `gcloud run deploy` locally for routine changes.
- Make infrastructure changes in `infra/` and open a PR so `.github/workflows/infra.yml` runs `bazel test //infra/...`, `bazel run //infra:validate`, and `bazel run //infra:plan`. Merging to `main` runs `bazel run //infra:apply` automatically via keyless GCP Workload Identity Federation (OIDC).
- Production backend deploys run through `.github/workflows/release.yml` on `v*` release tags (or explicit `workflow_dispatch` with `deploy_backend=true`).
- Local `bazel run //infra:apply` is reserved strictly for one-time bootstrap steps that require personal user ownership (such as initial Google Search Console domain-mapping creation).
