resource "google_service_account" "backend" {
  project      = var.project_id
  account_id   = "ducks-backend-run"
  display_name = "Ducks Backend Cloud Run Runtime"
}

resource "google_project_iam_member" "backend_firestore" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.backend.email}"
}

resource "google_project_iam_member" "backend_firebase_auth" {
  project = var.project_id
  role    = "roles/firebaseauth.admin"
  member  = "serviceAccount:${google_service_account.backend.email}"
}

resource "google_secret_manager_secret" "resend_api_key" {
  count     = var.enable_resend_email ? 1 : 0
  project   = var.project_id
  secret_id = "ducks-resend-api-key"

  replication {
    auto {}
  }

  depends_on = [google_project_service.enabled]
}

resource "google_secret_manager_secret_version" "resend_api_key" {
  count       = var.enable_resend_email ? 1 : 0
  secret      = google_secret_manager_secret.resend_api_key[0].id
  secret_data = resend_api_key.firebase_smtp[0].token
}

resource "google_secret_manager_secret_iam_member" "backend_resend_secret" {
  count     = var.enable_resend_email ? 1 : 0
  project   = var.project_id
  secret_id = google_secret_manager_secret.resend_api_key[0].secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.backend.email}"
}

resource "google_cloud_run_v2_service" "backend" {
  project  = var.project_id
  name     = var.service_name
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    service_account = google_service_account.backend.email

    scaling {
      min_instance_count = 0
      max_instance_count = var.max_instances
    }

    containers {
      image = var.initial_image

      ports {
        container_port = 8080
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle          = true
        startup_cpu_boost = true
      }

      env {
        name  = "DUCKS_DB_ENGINE"
        value = "firestore"
      }
      env {
        name  = "DUCKS_FIRESTORE_PROJECT_ID"
        value = var.project_id
      }
      env {
        name  = "DUCKS_FIRESTORE_DATABASE_ID"
        value = google_firestore_database.default.name
      }
      env {
        name  = "DUCKS_AUTH_PROVIDER"
        value = "firebase"
      }
      env {
        name  = "DUCKS_FIREBASE_PROJECT_ID"
        value = var.project_id
      }
      env {
        name  = "DUCKS_LOG_LEVEL"
        value = "info"
      }

      dynamic "env" {
        for_each = length(var.cors_allowed_origins) > 0 ? [1] : []
        content {
          name  = "DUCKS_CORS_ALLOWED_ORIGINS"
          value = join(",", var.cors_allowed_origins)
        }
      }

      dynamic "env" {
        for_each = var.enable_resend_email ? [1] : []
        content {
          name  = "DUCKS_EMAIL_FROM"
          value = "${var.email_sender_display_name} <${var.email_sender_local_part}@${var.email_domain}>"
        }
      }

      dynamic "env" {
        for_each = var.enable_resend_email ? [1] : []
        content {
          name = "DUCKS_RESEND_API_KEY"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.resend_api_key[0].secret_id
              version = "latest"
            }
          }
        }
      }

      startup_probe {
        http_get {
          path = "/health"
          port = 8080
        }
        initial_delay_seconds = 1
        period_seconds        = 3
        failure_threshold     = 10
        timeout_seconds       = 3
      }

      liveness_probe {
        http_get {
          path = "/health"
          port = 8080
        }
        period_seconds    = 30
        failure_threshold = 3
        timeout_seconds   = 3
      }
    }
  }

  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
      client,
      client_version,
    ]
  }

  depends_on = [
    google_project_service.enabled,
    google_project_iam_member.backend_firestore,
    google_project_iam_member.backend_firebase_auth,
    google_secret_manager_secret_version.resend_api_key,
    google_secret_manager_secret_iam_member.backend_resend_secret,
  ]
}

resource "google_cloud_run_v2_service_iam_member" "public_invoker" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.backend.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

resource "google_cloud_run_domain_mapping" "api" {
  count    = var.enable_domain_mapping ? 1 : 0
  project  = var.project_id
  location = var.region
  name     = var.domain

  metadata {
    namespace = var.project_id
  }

  spec {
    route_name = google_cloud_run_v2_service.backend.name
  }
}
