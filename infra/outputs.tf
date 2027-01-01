output "cloud_run_url" {
  description = "Default HTTPS URL assigned by Cloud Run."
  value       = google_cloud_run_v2_service.backend.uri
}

output "artifact_registry_repository" {
  description = "Full Artifact Registry Docker repository path for backend images."
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.ducks.repository_id}"
}

output "firebase_project_id" {
  description = "Firebase project ID (VITE_FIREBASE_PROJECT_ID)."
  value       = var.project_id
}

output "firebase_api_key" {
  description = "Public Firebase Web API key (VITE_FIREBASE_API_KEY)."
  value       = data.google_firebase_web_app_config.desktop.api_key
  sensitive   = true
}

output "firebase_auth_domain" {
  description = "Firebase Auth domain (VITE_FIREBASE_AUTH_DOMAIN)."
  value       = data.google_firebase_web_app_config.desktop.auth_domain
}

output "domain_mapping_records" {
  description = "DNS records to create in Cloudflare once domain mapping is enabled."
  value       = var.enable_domain_mapping ? google_cloud_run_domain_mapping.api[0].status[0].resource_records : []
}

output "resend_domain_id" {
  description = "Resend domain ID for Ducks transactional auth emails."
  value       = var.enable_resend_email ? resend_domain.ducks[0].id : null
}

output "resend_domain_status" {
  description = "Last recorded verification status of the Resend sending domain."
  value       = var.enable_resend_email && var.enable_cloudflare_dns ? resend_domain_verification.ducks[0].status : (var.enable_resend_email ? resend_domain.ducks[0].status : null)
}

output "email_sender_address" {
  description = "Configured From address for Firebase Auth emails via Resend SMTP."
  value       = var.enable_resend_email ? "${var.email_sender_local_part}@${var.email_domain}" : null
}
