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
