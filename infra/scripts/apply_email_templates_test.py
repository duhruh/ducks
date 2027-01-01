"""Unit tests for apply_email_templates and Ducks HTML email templates."""

from __future__ import annotations

import contextlib
import io
import json
import os
import unittest
import urllib.error
from unittest import mock

# Ensure Bazel runfiles path to infra/scripts is importable.
import apply_email_templates as mod


def _find_templates_dir() -> str:
    candidates = [
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "templates"),
        os.path.join(os.getcwd(), "infra", "templates"),
    ]
    for path in candidates:
        if os.path.isdir(path):
            return os.path.abspath(path)
    raise FileNotFoundError("Could not locate infra/templates directory")


class EmailTemplatesTest(unittest.TestCase):
    def test_all_templates_contain_required_placeholders(self) -> None:
        templates_dir = _find_templates_dir()
        expected = {
            "reset_password.html": ["%EMAIL%", "%LINK%"],
            "verify_email.html": ["%DISPLAY_NAME%", "%LINK%"],
            "change_email.html": ["%DISPLAY_NAME%", "%NEW_EMAIL%", "%LINK%"],
            "revert_second_factor.html": [
                "%DISPLAY_NAME%",
                "%SECOND_FACTOR%",
                "%LINK%",
            ],
        }
        for filename, placeholders in expected.items():
            html = mod._read_template(templates_dir, filename)
            self.assertIn("DUCKS", html, f"{filename} missing Ducks branding")
            self.assertIn("The Ducks team", html, f"{filename} missing 'The Ducks team' sign-off")
            self.assertNotIn("%APP_NAME%", html, f"{filename} should not expose raw %APP_NAME%")
            self.assertNotIn("<!DOCTYPE", html, f"{filename} should be an HTML fragment without DOCTYPE")
            self.assertNotIn("<head>", html, f"{filename} should be an HTML fragment without <head>")
            for ph in placeholders:
                self.assertIn(ph, html, f"{filename} missing required placeholder {ph}")

    def test_smtp_config_patches_custom_smtp_and_templates_without_leaking_secret(self) -> None:
        templates_dir = _find_templates_dir()
        calls: list[tuple[str, str, dict | None]] = []

        def fake_request(url: str, token: str, project_id: str, method: str = "GET", payload=None):
            calls.append((method, url, payload))
            return {}

        secret_token = "re_super_secret_test_token_12345"
        env = {
            "GOOGLE_OAUTH_ACCESS_TOKEN": "tok",
            "PROJECT_ID": "ducks-test",
            "TEMPLATES_DIR": templates_dir,
            "SENDER_DISPLAY_NAME": "Ducks",
            "SENDER_LOCAL_PART": "noreply",
            "SMTP_HOST": "smtp.resend.com",
            "SMTP_PORT": "465",
            "SMTP_SECURITY_MODE": "SSL",
            "SMTP_USERNAME": "resend",
            "SMTP_PASSWORD": secret_token,
            "SMTP_SENDER_EMAIL": "noreply@mail.ducks.duhruh.dev",
        }
        stdout_buf = io.StringIO()
        stderr_buf = io.StringIO()
        with mock.patch.dict(os.environ, env, clear=False), mock.patch.object(
            mod, "_request_json", side_effect=fake_request
        ), contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(stderr_buf):
            rc = mod.main()

        self.assertEqual(rc, 0)
        self.assertNotIn(secret_token, stdout_buf.getvalue())
        self.assertNotIn(secret_token, stderr_buf.getvalue())
        self.assertEqual(len(calls), 5)

        first_method, first_url, first_payload = calls[0]
        self.assertEqual(first_method, "PATCH")
        self.assertIn("notification.sendEmail.method", first_url)
        self.assertIn("notification.sendEmail.smtp", first_url)
        assert first_payload is not None
        send_email_cfg = first_payload["notification"]["sendEmail"]
        self.assertEqual(send_email_cfg["method"], "CUSTOM_SMTP")
        self.assertEqual(
            send_email_cfg["smtp"],
            {
                "senderEmail": "noreply@mail.ducks.duhruh.dev",
                "host": "smtp.resend.com",
                "port": 465,
                "username": "resend",
                "password": secret_token,
                "securityMode": "SSL",
            },
        )

        for method, url, payload in calls[1:]:
            self.assertEqual(method, "PATCH")
            self.assertIn("senderDisplayName", url)
            self.assertIn("subject", url)
            self.assertIn("body", url)
            self.assertIn("bodyFormat", url)
            self.assertNotIn("senderLocalPart", url)
            assert payload is not None
            tpl = next(iter(payload["notification"]["sendEmail"].values()))
            self.assertEqual(tpl["bodyFormat"], "HTML")
            self.assertNotIn("senderLocalPart", tpl)
            self.assertEqual(tpl["senderDisplayName"], "Ducks")
            self.assertIn("The Ducks team", tpl["body"])

    def test_custom_smtp_template_http_error_logs_detail_without_leaking_secret(self) -> None:
        templates_dir = _find_templates_dir()
        secret_token = "re_super_secret_test_token_67890"
        error_body = json.dumps(
            {
                "error": {
                    "code": 400,
                    "message": "TEMPLATE_REJECTED_BY_TEST",
                    "status": "INVALID_ARGUMENT",
                }
            }
        )

        def fake_request(url: str, token: str, project_id: str, method: str = "GET", payload=None):
            if "notification.sendEmail.smtp" in url:
                return {}
            raise urllib.error.HTTPError(
                url, 400, "Bad Request", {}, io.BytesIO(error_body.encode("utf-8"))
            )

        env = {
            "GOOGLE_OAUTH_ACCESS_TOKEN": "tok",
            "PROJECT_ID": "ducks-test",
            "TEMPLATES_DIR": templates_dir,
            "SENDER_DISPLAY_NAME": "Ducks",
            "SMTP_HOST": "smtp.resend.com",
            "SMTP_PORT": "465",
            "SMTP_SECURITY_MODE": "SSL",
            "SMTP_USERNAME": "resend",
            "SMTP_PASSWORD": secret_token,
            "SMTP_SENDER_EMAIL": "noreply@mail.ducks.duhruh.dev",
        }
        stdout_buf = io.StringIO()
        stderr_buf = io.StringIO()
        with mock.patch.dict(os.environ, env, clear=False), mock.patch.object(
            mod, "_request_json", side_effect=fake_request
        ), contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(stderr_buf):
            rc = mod.main()

        self.assertEqual(rc, 1)
        self.assertIn("TEMPLATE_REJECTED_BY_TEST", stderr_buf.getvalue())
        self.assertNotIn(secret_token, stdout_buf.getvalue())
        self.assertNotIn(secret_token, stderr_buf.getvalue())

    def test_custom_smtp_falls_back_gracefully_on_not_allowed(self) -> None:
        templates_dir = _find_templates_dir()
        secret_token = "re_super_secret_fallback_token"
        urls: list[str] = []

        def http_400_not_allowed(url: str) -> urllib.error.HTTPError:
            body = json.dumps(
                {
                    "error": {
                        "code": 400,
                        "message": "EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED",
                        "status": "INVALID_ARGUMENT",
                    }
                }
            ).encode("utf-8")
            return urllib.error.HTTPError(url, 400, "Bad Request", {}, io.BytesIO(body))

        def fake_request(url: str, token: str, project_id: str, method: str = "GET", payload=None):
            urls.append(url)
            if "notification.sendEmail.smtp" in url:
                return {}
            if "bodyFormat" in url:
                raise http_400_not_allowed(url)
            if "subject" in url:
                raise http_400_not_allowed(url)
            return {}

        env = {
            "GOOGLE_OAUTH_ACCESS_TOKEN": "tok",
            "PROJECT_ID": "ducks-test",
            "TEMPLATES_DIR": templates_dir,
            "SENDER_DISPLAY_NAME": "Ducks",
            "SMTP_HOST": "smtp.resend.com",
            "SMTP_PORT": "465",
            "SMTP_SECURITY_MODE": "SSL",
            "SMTP_USERNAME": "resend",
            "SMTP_PASSWORD": secret_token,
            "SMTP_SENDER_EMAIL": "noreply@mail.ducks.duhruh.dev",
        }
        stdout_buf = io.StringIO()
        stderr_buf = io.StringIO()
        with mock.patch.dict(os.environ, env, clear=False), mock.patch.object(
            mod, "_request_json", side_effect=fake_request
        ), contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(stderr_buf):
            rc = mod.main()

        self.assertEqual(rc, 0)
        # 1 SMTP patch + 4 templates * (full rejected + displayName+subject rejected + displayName ok)
        self.assertEqual(len(urls), 13)
        self.assertIn("Configured Identity Platform CUSTOM_SMTP", stdout_buf.getvalue())
        self.assertIn("Applied partial template fields", stdout_buf.getvalue())
        self.assertNotIn(secret_token, stdout_buf.getvalue())
        self.assertNotIn(secret_token, stderr_buf.getvalue())

    def test_custom_smtp_applies_all_four_full_html_templates(self) -> None:
        templates_dir = _find_templates_dir()
        calls: list[tuple[str, str, dict | None]] = []

        def fake_request(url: str, token: str, project_id: str, method: str = "GET", payload=None):
            calls.append((method, url, payload))
            if method == "GET":
                return {"notification": {"sendEmail": {"method": "CUSTOM_SMTP"}}}
            return {}

        env = {
            "GOOGLE_OAUTH_ACCESS_TOKEN": "tok",
            "PROJECT_ID": "ducks-test",
            "TEMPLATES_DIR": templates_dir,
            "SENDER_DISPLAY_NAME": "Ducks",
        }
        with mock.patch.dict(os.environ, env, clear=False), mock.patch.object(
            mod, "_request_json", side_effect=fake_request
        ):
            rc = mod.main()

        self.assertEqual(rc, 0)
        patch_calls = [c for c in calls if c[0] == "PATCH"]
        self.assertEqual(len(patch_calls), 4)
        for _method, _url, payload in patch_calls:
            assert payload is not None
            send_email = payload["notification"]["sendEmail"]
            tpl = next(iter(send_email.values()))
            self.assertEqual(tpl["bodyFormat"], "HTML")
            self.assertEqual(tpl["senderDisplayName"], "Ducks")
            self.assertIn("%LINK%", tpl["body"])

    def test_default_sender_falls_back_gracefully_on_not_allowed(self) -> None:
        templates_dir = _find_templates_dir()
        masks: list[str] = []

        def http_400_not_allowed(url: str) -> urllib.error.HTTPError:
            body = json.dumps(
                {
                    "error": {
                        "code": 400,
                        "message": "EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED",
                        "status": "INVALID_ARGUMENT",
                    }
                }
            ).encode("utf-8")
            return urllib.error.HTTPError(url, 400, "Bad Request", {}, io.BytesIO(body))

        def fake_request(url: str, token: str, project_id: str, method: str = "GET", payload=None):
            if method == "GET":
                return {"notification": {"sendEmail": {"method": "DEFAULT"}}}
            masks.append(url)
            if "subject" in url:
                raise http_400_not_allowed(url)
            return {}

        env = {
            "GOOGLE_OAUTH_ACCESS_TOKEN": "tok",
            "PROJECT_ID": "ducks-test",
            "TEMPLATES_DIR": templates_dir,
            "SENDER_DISPLAY_NAME": "Ducks",
        }
        with mock.patch.dict(os.environ, env, clear=False), mock.patch.object(
            mod, "_request_json", side_effect=fake_request
        ):
            rc = mod.main()

        self.assertEqual(rc, 0)
        # 4 templates * (senderDisplayName+subject rejected + senderDisplayName fallback ok)
        self.assertEqual(len(masks), 8)
        self.assertTrue(any("senderDisplayName" in m and "subject" not in m for m in masks))


if __name__ == "__main__":
    raise SystemExit(unittest.main())
