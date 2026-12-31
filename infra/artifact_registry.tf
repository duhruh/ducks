resource "google_artifact_registry_repository" "ducks" {
  project       = var.project_id
  location      = var.region
  repository_id = var.artifact_registry_repo
  description   = "Container images for the Ducks backend"
  format        = "DOCKER"

  # Keep only the 5 most recent image versions so storage stays comfortably
  # below the 0.5 GB Artifact Registry Always Free tier.
  cleanup_policies {
    id     = "keep-recent-versions"
    action = "KEEP"
    most_recent_versions {
      keep_count = 5
    }
  }

  cleanup_policies {
    id     = "delete-older-versions"
    action = "DELETE"
    condition {
      tag_state = "ANY"
    }
  }

  depends_on = [google_project_service.enabled]
}
