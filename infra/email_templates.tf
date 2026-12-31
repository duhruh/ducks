data "google_client_config" "default" {}

locals {
  email_template_is_windows = substr(pathexpand("~"), 0, 1) != "/"
  email_templates_dir       = "${path.module}/templates"
  email_template_script     = "${path.module}/scripts/apply_email_templates.py"
}

resource "terraform_data" "email_templates" {
  depends_on = [google_identity_platform_config.default]

  triggers_replace = {
    project_id            = var.project_id
    sender_display_name   = "Ducks"
    script_sha256         = filesha256(local.email_template_script)
    reset_password_sha256 = filesha256("${local.email_templates_dir}/reset_password.html")
    verify_email_sha256   = filesha256("${local.email_templates_dir}/verify_email.html")
    change_email_sha256   = filesha256("${local.email_templates_dir}/change_email.html")
    revert_2fa_sha256     = filesha256("${local.email_templates_dir}/revert_second_factor.html")
  }

  provisioner "local-exec" {
    interpreter = local.email_template_is_windows ? ["powershell", "-NoProfile", "-Command"] : ["/bin/sh", "-c"]
    command     = local.email_template_is_windows ? "& $env:TERRAFORM_PYTHON '${local.email_template_script}'" : "\"$TERRAFORM_PYTHON\" \"${local.email_template_script}\""

    environment = {
      GOOGLE_OAUTH_ACCESS_TOKEN = data.google_client_config.default.access_token
      PROJECT_ID                = var.project_id
      TEMPLATES_DIR             = local.email_templates_dir
      SENDER_DISPLAY_NAME       = "Ducks"
    }
  }
}
