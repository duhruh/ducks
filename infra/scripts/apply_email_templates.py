"""Applies Ducks-themed HTML email templates to Google Cloud Identity Platform.

Uses Python stdlib only so it runs identically on Windows ADC and Linux GitHub Actions OIDC
without requiring `gcloud` or `curl` inside Terraform local-exec.

Note: Google Identity Platform blocks programmatic template updates on the `DEFAULT`
email sender (`400 EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`). When `method == "CUSTOM_SMTP"`,
all 4 full HTML Ducks-themed templates are applied automatically; otherwise this script
attempts `senderDisplayName` / `subject` and exits 0 cleanly with a clear notice so
`terraform apply` stays green until a custom SMTP provider is configured.
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request


TEMPLATES = [
    ("resetPasswordTemplate", "reset_password.html", "Reset your Ducks password"),
    ("verifyEmailTemplate", "verify_email.html", "Verify your Ducks email address"),
    ("changeEmailTemplate", "change_email.html", "Your Ducks email address was updated"),
    (
        "revertSecondFactorAdditionTemplate",
        "revert_second_factor.html",
        "Two-factor authentication added to your Ducks account",
    ),
]


def _request_json(
    url: str, token: str, project_id: str, method: str = "GET", payload: dict | None = None
) -> dict:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "x-goog-user-project": project_id,
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        return json.loads(raw) if raw else {}


def _patch_config(project_id: str, token: str, update_mask: str, payload: dict) -> None:
    query = urllib.parse.urlencode({"updateMask": update_mask})
    url = f"https://identitytoolkit.googleapis.com/admin/v2/projects/{project_id}/config?{query}"
    _request_json(url, token, project_id, method="PATCH", payload=payload)


def _read_template(templates_dir: str, filename: str) -> str:
    with open(os.path.join(templates_dir, filename), "r", encoding="utf-8") as fh:
        return fh.read()


def _is_update_not_allowed(err: urllib.error.HTTPError) -> tuple[bool, str]:
    detail = err.read().decode("utf-8", errors="replace")
    return (err.code == 400 and "EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED" in detail), detail


def _apply_partial_template(
    project_id: str,
    token: str,
    key: str,
    sender_display_name: str,
    subject: str,
) -> tuple[str | None, str | None]:
    """Attempts senderDisplayName+subject, then senderDisplayName only.

    Returns (applied_label, fatal_error_message).
    """
    try:
        _patch_config(
            project_id,
            token,
            f"notification.sendEmail.{key}.senderDisplayName,notification.sendEmail.{key}.subject",
            {
                "notification": {
                    "sendEmail": {
                        key: {
                            "senderDisplayName": sender_display_name,
                            "subject": subject,
                        }
                    }
                }
            },
        )
        return f"{key}(senderDisplayName+subject)", None
    except urllib.error.HTTPError as err:
        not_allowed, detail = _is_update_not_allowed(err)
        if not not_allowed:
            return None, f"Failed updating {key} ({err.code}): {detail}"

    try:
        _patch_config(
            project_id,
            token,
            f"notification.sendEmail.{key}.senderDisplayName",
            {
                "notification": {
                    "sendEmail": {
                        key: {
                            "senderDisplayName": sender_display_name,
                        }
                    }
                }
            },
        )
        return f"{key}(senderDisplayName)", None
    except urllib.error.HTTPError as err:
        not_allowed, detail = _is_update_not_allowed(err)
        if not not_allowed:
            return None, f"Failed updating {key} senderDisplayName ({err.code}): {detail}"
        return None, None


def main() -> int:
    token = os.environ.get("GOOGLE_OAUTH_ACCESS_TOKEN", "").strip()
    project_id = os.environ.get("PROJECT_ID", "").strip()
    templates_dir = os.environ.get("TEMPLATES_DIR", "").strip()
    sender_display_name = os.environ.get("SENDER_DISPLAY_NAME", "Ducks").strip() or "Ducks"
    sender_local_part = os.environ.get("SENDER_LOCAL_PART", "noreply").strip() or "noreply"
    smtp_host = os.environ.get("SMTP_HOST", "").strip()
    smtp_port_raw = os.environ.get("SMTP_PORT", "465").strip() or "465"
    smtp_security_mode = os.environ.get("SMTP_SECURITY_MODE", "SSL").strip() or "SSL"
    smtp_username = os.environ.get("SMTP_USERNAME", "resend").strip() or "resend"
    smtp_password = os.environ.get("SMTP_PASSWORD", "").strip()
    smtp_sender_email = os.environ.get("SMTP_SENDER_EMAIL", "").strip()

    if not token or not project_id or not templates_dir:
        print(
            "GOOGLE_OAUTH_ACCESS_TOKEN, PROJECT_ID, and TEMPLATES_DIR are required.",
            file=sys.stderr,
        )
        return 2

    if smtp_host and smtp_password and smtp_sender_email:
        smtp_port = int(smtp_port_raw)
        try:
            _patch_config(
                project_id,
                token,
                "notification.sendEmail.method,notification.sendEmail.smtp",
                {
                    "notification": {
                        "sendEmail": {
                            "method": "CUSTOM_SMTP",
                            "smtp": {
                                "senderEmail": smtp_sender_email,
                                "host": smtp_host,
                                "port": smtp_port,
                                "username": smtp_username,
                                "password": smtp_password,
                                "securityMode": smtp_security_mode,
                            },
                        }
                    }
                },
            )
        except urllib.error.HTTPError as err:
            detail = err.read().decode("utf-8", errors="replace")
            print(f"Failed configuring CUSTOM_SMTP ({err.code}): {detail}", file=sys.stderr)
            return 1
        print(
            "Configured Identity Platform CUSTOM_SMTP: "
            f"host={smtp_host} port={smtp_port} securityMode={smtp_security_mode} "
            f"senderEmail={smtp_sender_email}"
        )
        email_method = "CUSTOM_SMTP"
    else:
        cfg_url = f"https://identitytoolkit.googleapis.com/admin/v2/projects/{project_id}/config"
        cfg = _request_json(cfg_url, token, project_id, method="GET")
        email_method = cfg.get("notification", {}).get("sendEmail", {}).get("method", "DEFAULT")
        print(f"Identity Platform sendEmail.method = {email_method}")

    applied_full: list[str] = []
    applied_partial: list[str] = []
    blocked_templates: list[str] = []

    if email_method == "CUSTOM_SMTP":
        for key, filename, subject in TEMPLATES:
            html_body = _read_template(templates_dir, filename)
            update_mask = (
                f"notification.sendEmail.{key}.senderDisplayName,"
                f"notification.sendEmail.{key}.subject,"
                f"notification.sendEmail.{key}.body,"
                f"notification.sendEmail.{key}.bodyFormat"
            )
            payload = {
                "notification": {
                    "sendEmail": {
                        key: {
                            "senderDisplayName": sender_display_name,
                            "subject": subject,
                            "body": html_body,
                            "bodyFormat": "HTML",
                        }
                    }
                }
            }
            try:
                _patch_config(project_id, token, update_mask, payload)
                applied_full.append(key)
            except urllib.error.HTTPError as err:
                not_allowed, detail = _is_update_not_allowed(err)
                if not not_allowed:
                    print(f"Failed updating {key} ({err.code}): {detail}", file=sys.stderr)
                    return 1
                partial, fatal = _apply_partial_template(
                    project_id, token, key, sender_display_name, subject
                )
                if fatal:
                    print(fatal, file=sys.stderr)
                    return 1
                if partial:
                    applied_partial.append(partial)
                else:
                    blocked_templates.append(key)
    else:
        for key, _filename, subject in TEMPLATES:
            partial, fatal = _apply_partial_template(
                project_id, token, key, sender_display_name, subject
            )
            if fatal:
                print(fatal, file=sys.stderr)
                return 1
            if partial:
                applied_partial.append(partial)
            else:
                blocked_templates.append(key)

    if applied_full:
        print(f"Applied full Ducks HTML templates: {', '.join(applied_full)}")
    if applied_partial:
        print(f"Applied partial template fields: {', '.join(applied_partial)}")
    if blocked_templates:
        if email_method == "CUSTOM_SMTP":
            print(
                "Skipped programmatic template updates under CUSTOM_SMTP (Google returned "
                "project-level anti-abuse lock EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED): "
                f"{', '.join(blocked_templates)}. "
                "Request a template-update unlock via Firebase Support or send branded HTML "
                "emails directly from the backend via Firebase Admin SDK + Resend."
            )
        else:
            print(
                "Skipped programmatic updates under DEFAULT sender (Google returned "
                f"EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED): {', '.join(blocked_templates)}. "
                "Configure CUSTOM_SMTP (e.g. Resend/Brevo) or edit Sender Name in Firebase Console "
                "to activate the Ducks HTML templates in infra/templates/."
            )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
