"""Unit tests for apply_email_templates and Ducks HTML email templates."""

from __future__ import annotations

import io
import json
import os
import sys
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
            "reset_password.html": ["%APP_NAME%", "%EMAIL%", "%LINK%"],
            "verify_email.html": ["%APP_NAME%", "%DISPLAY_NAME%", "%LINK%"],
            "change_email.html": ["%APP_NAME%", "%DISPLAY_NAME%", "%NEW_EMAIL%", "%LINK%"],
            "revert_second_factor.html": [
                "%APP_NAME%",
                "%DISPLAY_NAME%",
                "%SECOND_FACTOR%",
                "%LINK%",
            ],
        }
        for filename, placeholders in expected.items():
            html = mod._read_template(templates_dir, filename)
            self.assertIn("DUCKS", html, f"{filename} missing Ducks branding")
            for ph in placeholders:
                self.assertIn(ph, html, f"{filename} missing required placeholder {ph}")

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
