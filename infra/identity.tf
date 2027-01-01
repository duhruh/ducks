resource "google_firebase_project" "default" {
  provider = google-beta
  project  = var.project_id

  depends_on = [google_project_service.enabled]
}

resource "google_identity_platform_config" "default" {
  project = var.project_id

  autodelete_anonymous_users = false

  sign_in {
    allow_duplicate_emails = false

    email {
      enabled           = true
      password_required = true
    }

    phone_number {
      enabled = false
    }
  }

  mfa {
    state = "ENABLED"

    provider_configs {
      state = "ENABLED"
      totp_provider_config {
        adjacent_intervals = 1
      }
    }
  }

  authorized_domains = [
    "localhost",
    var.domain,
    "ducks.duhruh.dev",
    "duhruh.me",
  ]

  depends_on = [google_firebase_project.default]
}

resource "google_firebase_web_app" "desktop" {
  provider     = google-beta
  project      = var.project_id
  display_name = "Ducks Desktop"

  depends_on = [google_firebase_project.default]
}

data "google_firebase_web_app_config" "desktop" {
  provider   = google-beta
  project    = var.project_id
  web_app_id = google_firebase_web_app.desktop.app_id
}
