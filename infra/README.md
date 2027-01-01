# Ducks Cloud Infrastructure (GCP + Firebase)

Terraform configuration targeting **\$0/mo Always Free tiers** in `us-central1`:

- **Cloud Run v2** (`ducks-backend`, scale-to-zero `min=0`, `max=2`, `512Mi`)
- **Cloud Firestore** (`(default)` Native mode + composite indexes + deny-all `firestore.rules`)
- **Firebase Authentication / Identity Platform** (Email/Password + password reset + email verification + free TOTP MFA; SMS disabled)
- **Artifact Registry** (Docker repo with cleanup policy keeping the 5 most recent versions)
- **Custom Domain Mapping** (`api.ducks.duhruh.dev` -> `ghs.googlehosted.com`, Google-managed TLS)
- **Cloudflare DNS** (`api.ducks.duhruh.dev` CNAME, Resend SPF/DKIM records, and DMARC policy for `mail.ducks.duhruh.dev`)
- **Resend + Firebase `CUSTOM_SMTP`** (`mail.ducks.duhruh.dev` sending domain, domain verification, scoped sending-only SMTP API key, and Ducks-branded HTML auth email templates)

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
   - `CLOUDFLARE_ZONE_ID` (Cloudflare zone ID for `duhruh.dev`)
   - `CLOUDFLARE_API_RECORD_IMPORT_ID` (optional existing Cloudflare DNS record ID for `api.ducks.duhruh.dev` to import on first apply)
   - `EMAIL_DOMAIN` (`mail.ducks.duhruh.dev`)
4. Configure GitHub Actions repository secrets for DNS & email automation:
   - `CLOUDFLARE_API_TOKEN` (Cloudflare API token with `Zone:DNS:Edit` on `duhruh.dev`)
   - `RESEND_API_KEY` (Resend `full_access` API key used by Terraform to manage the sending domain and create the scoped `ducks-firebase-smtp` sending-only key)
5. Verify `duhruh.dev` in Google Search Console (TXT record in Cloudflare), set `enable_domain_mapping = true`, and merge to `main` so `.github/workflows/infra.yml` applies the full stack.
