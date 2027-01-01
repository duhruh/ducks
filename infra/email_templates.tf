data "google_client_config" "default" {}

locals {
  email_template_is_windows = substr(pathexpand("~"), 0, 1) != "/"
  email_templates_dir       = "${path.module}/templates"
  email_template_script     = "${path.module}/scripts/apply_email_templates.py"
}

resource "terraform_data" "email_templates" {
  depends_on = [
    google_identity_platform_config.default,
    resend_api_key.firebase_smtp,
    resend_domain_verification.ducks,
  ]

  triggers_replace = {
    project_id            = var.project_id
    sender_display_name   = var.email_sender_display_name
    sender_local_part     = var.email_sender_local_part
    smtp_enabled          = tostring(var.enable_resend_email)
    smtp_host             = var.enable_resend_email ? "smtp.resend.com" : ""
    smtp_port             = var.enable_resend_email ? "465" : ""
    smtp_sender_email     = var.enable_resend_email ? "${var.email_sender_local_part}@${var.email_domain}" : ""
    smtp_password_sha256  = var.enable_resend_email ? sha256(resend_api_key.firebase_smtp[0].token) : ""
    script_sha256         = filesha256(local.email_template_script)
    reset_password_sha256 = filesha256("${local.email_templates_dir}/reset_password.html")
    verify_email_sha256   = filesha256("${local.email_templates_dir}/verify_email.html")
    change_email_sha256   = filesha256("${local.email_templates_dir}/change_email.html")
    revert_2fa_sha256     = filesha256("${local.email_templates_dir}/revert_second_factor.html")
  }

  provisioner "local-exec" {
    interpreter = local.email_template_is_windows ? ["powershell", "-NoProfile", "-Command"] : ["/bin/sh", "-c"]
    command     = local.email_template_is_windows ? "& $env:DUCKS_APPLY_EMAIL_TEMPLATES_BIN" : "\"$DUCKS_APPLY_EMAIL_TEMPLATES_BIN\""

    environment = {
      GOOGLE_OAUTH_ACCESS_TOKEN = data.google_client_config.default.access_token
      PROJECT_ID                = var.project_id
      TEMPLATES_DIR             = local.email_templates_dir
      SENDER_DISPLAY_NAME       = var.email_sender_display_name
      SENDER_LOCAL_PART         = var.email_sender_local_part
      SMTP_HOST                 = var.enable_resend_email ? "smtp.resend.com" : ""
      SMTP_PORT                 = var.enable_resend_email ? "465" : ""
      SMTP_SECURITY_MODE        = var.enable_resend_email ? "SSL" : ""
      SMTP_USERNAME             = var.enable_resend_email ? "resend" : ""
      SMTP_PASSWORD             = var.enable_resend_email ? resend_api_key.firebase_smtp[0].token : ""
      SMTP_SENDER_EMAIL         = var.enable_resend_email ? "${var.email_sender_local_part}@${var.email_domain}" : ""
    }
  }
}
