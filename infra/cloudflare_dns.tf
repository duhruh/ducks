import {
  for_each = var.enable_cloudflare_dns && var.enable_domain_mapping && var.cloudflare_api_record_import_id != "" ? toset(["api"]) : toset([])
  to       = cloudflare_dns_record.api[each.key]
  id       = "${var.cloudflare_zone_id}/${var.cloudflare_api_record_import_id}"
}

resource "cloudflare_dns_record" "api" {
  for_each = var.enable_cloudflare_dns && var.enable_domain_mapping ? toset(["api"]) : toset([])

  zone_id = var.cloudflare_zone_id
  name    = var.domain
  type    = "CNAME"
  content = "ghs.googlehosted.com"
  ttl     = 1
  proxied = false
  comment = "Ducks Cloud Run backend (DNS-only for Google-managed TLS)"

  depends_on = [google_cloud_run_domain_mapping.api]
}

locals {
  resend_record_specs = {
    dkim      = { record = "DKIM", type = "TXT" }
    spf_mx    = { record = "SPF", type = "MX" }
    spf_txt   = { record = "SPF", type = "TXT" }
    spf_cname = { record = "SPF", type = "CNAME" }
  }
}

resource "cloudflare_dns_record" "resend" {
  for_each = var.enable_cloudflare_dns && var.enable_resend_email ? local.resend_record_specs : {}

  zone_id = var.cloudflare_zone_id
  name = (
    endswith(
      one([for r in resend_domain.ducks[0].records : r.name if r.record == each.value.record && r.type == each.value.type]),
      ".${var.cloudflare_zone_name}"
    ) || one([for r in resend_domain.ducks[0].records : r.name if r.record == each.value.record && r.type == each.value.type]) == var.cloudflare_zone_name
    ? one([for r in resend_domain.ducks[0].records : r.name if r.record == each.value.record && r.type == each.value.type])
    : "${one([for r in resend_domain.ducks[0].records : r.name if r.record == each.value.record && r.type == each.value.type])}.${var.cloudflare_zone_name}"
  )
  type = each.value.type
  content = (
    each.value.type == "TXT"
    ? (
      startswith(one([for r in resend_domain.ducks[0].records : r.value if r.record == each.value.record && r.type == each.value.type]), "\"")
      ? one([for r in resend_domain.ducks[0].records : r.value if r.record == each.value.record && r.type == each.value.type])
      : format("\"%s\"", one([for r in resend_domain.ducks[0].records : r.value if r.record == each.value.record && r.type == each.value.type]))
    )
    : one([for r in resend_domain.ducks[0].records : r.value if r.record == each.value.record && r.type == each.value.type])
  )
  priority = each.value.type == "MX" ? one([for r in resend_domain.ducks[0].records : r.priority if r.record == each.value.record && r.type == each.value.type]) : null
  ttl      = 1
  proxied  = false
  comment  = "Resend ${each.value.record} (${each.value.type}) for ${var.email_domain}"
}

resource "cloudflare_dns_record" "dmarc" {
  count = var.enable_cloudflare_dns && var.enable_resend_email ? 1 : 0

  zone_id = var.cloudflare_zone_id
  name    = "_dmarc.${var.email_domain}"
  type    = "TXT"
  content = "\"v=DMARC1; p=none;\""
  ttl     = 1
  proxied = false
  comment = "DMARC policy for ${var.email_domain}"
}
