variable "project_id" {
  description = "GCP project ID hosting Ducks production infrastructure."
  type        = string
}

variable "region" {
  description = "GCP region (us-central1 stays within Always Free tiers for Cloud Run and Firestore)."
  type        = string
  default     = "us-central1"
}

variable "domain" {
  description = "Custom domain mapped to the Cloud Run backend service."
  type        = string
  default     = "api.ducks.duhruh.dev"
}

variable "enable_domain_mapping" {
  description = "Enable Cloud Run custom domain mapping after verifying the domain in Google Search Console."
  type        = bool
  default     = false
}

variable "artifact_registry_repo" {
  description = "Artifact Registry Docker repository ID for backend OCI images."
  type        = string
  default     = "ducks"
}

variable "service_name" {
  description = "Cloud Run v2 service name for the Ducks sharing backend."
  type        = string
  default     = "ducks-backend"
}

variable "max_instances" {
  description = "Hard upper bound on Cloud Run instances to guard against unexpected billing."
  type        = number
  default     = 2
}

variable "cors_allowed_origins" {
  description = "Optional list of allowed CORS origins for the backend HTTP gateway (empty allows all)."
  type        = list(string)
  default     = []
}

variable "initial_image" {
  description = "Bootstrap container image used before the first v* release pushes ducks/backend."
  type        = string
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "enable_cloudflare_dns" {
  description = "Manage Cloudflare DNS records for Ducks (API domain mapping and Resend email authentication)."
  type        = bool
  default     = false
}

variable "cloudflare_zone_id" {
  description = "Cloudflare Zone ID hosting duhruh.dev."
  type        = string
  default     = ""
}

variable "cloudflare_zone_name" {
  description = "Cloudflare root zone name used to normalize relative DNS record names returned by Resend."
  type        = string
  default     = "duhruh.dev"
}

variable "cloudflare_api_record_import_id" {
  description = "Optional existing Cloudflare DNS record ID for api.ducks.duhruh.dev to declaratively import on first apply."
  type        = string
  default     = ""
}

variable "enable_resend_email" {
  description = "Provision Resend sending domain, sending-only SMTP API key, and Firebase Identity Platform CUSTOM_SMTP."
  type        = bool
  default     = false
}

variable "email_domain" {
  description = "Subdomain registered in Resend for transactional Ducks auth emails."
  type        = string
  default     = "mail.ducks.duhruh.dev"
}

variable "email_region" {
  description = "Resend sending region (us-east-1 is closest to GCP us-central1)."
  type        = string
  default     = "us-east-1"
}

variable "email_sender_local_part" {
  description = "Local part of the From address for Ducks auth emails."
  type        = string
  default     = "noreply"
}

variable "email_sender_display_name" {
  description = "Display name shown as the sender of Ducks auth emails."
  type        = string
  default     = "Ducks"
}
