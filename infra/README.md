# Ducks Cloud Infrastructure (GCP + Firebase)

Terraform configuration targeting **\$0/mo Always Free tiers** in `us-central1`:

- **Cloud Run v2** (`ducks-backend`, scale-to-zero `min=0`, `max=2`, `512Mi`)
- **Cloud Firestore** (`(default)` Native mode + composite indexes + deny-all `firestore.rules`)
- **Firebase Authentication / Identity Platform** (Email/Password + password reset + email verification + free TOTP MFA; SMS disabled)
- **Artifact Registry** (Docker repo with cleanup policy keeping the 5 most recent versions)
- **Custom Domain Mapping** (`api.ducks.duhruh.dev` -> `ghs.googlehosted.com`, Google-managed TLS)

## Bazel Commands

Terraform is fetched automatically by Bazel — no local `terraform` install is required:

```powershell
# Format check (hermetic test)
bazelisk test --test_output=errors //infra/...

# Auto-format .tf files
bazelisk run //infra:fmt

# Validate config offline (no GCP credentials required)
bazelisk run //infra:validate

# Plan / apply against remote GCS state
bazelisk run //infra:plan -- -backend-config="bucket=<STATE_BUCKET>" -var="project_id=<PROJECT_ID>"
bazelisk run //infra:apply -- -backend-config="bucket=<STATE_BUCKET>" -var="project_id=<PROJECT_ID>"
```

## One-Time Live Bootstrap (After CI/Code Verification)

1. Create a GCP project (e.g. `ducks-prod`), link billing, and add a \$1/\$5 budget alert.
2. Create a GCS state bucket in `us-central1` for Terraform state.
3. Configure Workload Identity Federation (OIDC) for GitHub Actions and set repository variables:
   - `GCP_PROJECT_ID`
   - `GCP_REGION` (`us-central1`)
   - `GCP_TF_STATE_BUCKET`
   - `GCP_WIF_PROVIDER`
   - `GCP_TERRAFORM_SA`
   - `GCP_DEPLOY_SA`
   - `DUCKS_API_DOMAIN` (`api.ducks.duhruh.dev`)
   - `VITE_ENABLE_CLOUD_ACCOUNTS` (`true`)
   - `VITE_AUTH_URL` (`https://api.ducks.duhruh.dev`)
   - `VITE_GRAPH_URL` (`https://api.ducks.duhruh.dev`)
   - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` (from Terraform outputs)
4. Verify `duhruh.dev` in Google Search Console (TXT record in Cloudflare), set `enable_domain_mapping = true`, apply Terraform, and add the `CNAME` record `api.ducks.duhruh.dev` -> `ghs.googlehosted.com` (DNS-only) in Cloudflare.
