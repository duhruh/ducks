resource "resend_domain" "ducks" {
  count = var.enable_resend_email ? 1 : 0

  name   = var.email_domain
  region = var.email_region

  capabilities = {
    sending   = "enabled"
    receiving = "disabled"
  }
}

resource "resend_domain_verification" "ducks" {
  count = var.enable_resend_email && var.enable_cloudflare_dns ? 1 : 0

  domain_id           = resend_domain.ducks[0].id
  wait_until_verified = false

  depends_on = [
    cloudflare_dns_record.resend,
    cloudflare_dns_record.dmarc,
  ]
}

resource "resend_api_key" "firebase_smtp" {
  count = var.enable_resend_email ? 1 : 0

  name       = "ducks-firebase-smtp"
  permission = "sending_access"
  domain_id  = resend_domain.ducks[0].id
}
