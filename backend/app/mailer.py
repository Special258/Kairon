"""Transactional email delivery for Kairon verification codes.

Sends asynchronously over HTTPS using a transactional API provider
(Resend, Brevo, or Postmark) configured solely via environment variables.
Never uses personal SMTP accounts, personal email addresses, or Google branding.
Never logs, stores, or leaks plaintext verification codes in subjects or telemetry.
"""

import html
import os
from datetime import datetime, timezone
from typing import Any, Dict, Optional

import httpx
from dotenv import load_dotenv

_BACKEND_ENV_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".env"))
if os.path.exists(_BACKEND_ENV_PATH):
    load_dotenv(_BACKEND_ENV_PATH, override=False)


class EmailDeliveryError(Exception):
    """Raised when the transactional email provider fails or is unreachable."""


def get_mailer_config() -> Dict[str, str]:
    """Reads transactional email configuration purely from environment variables."""
    provider = (os.getenv("EMAIL_PROVIDER", "resend") or "resend").strip().lower()
    domain = (os.getenv("EMAIL_DOMAIN", "yourdomain.com") or "yourdomain.com").strip().lower()
    from_name = (os.getenv("EMAIL_FROM_NAME", "Kairon") or "Kairon").strip()
    from_address = (os.getenv("EMAIL_FROM_ADDRESS", "") or f"no-reply@{domain}").strip().lower()
    api_key = (os.getenv("EMAIL_API_KEY", "") or "").strip()
    reply_to = (os.getenv("EMAIL_REPLY_TO", "") or "").strip()
    return {
        "provider": provider,
        "domain": domain,
        "from_name": from_name,
        "from_address": from_address,
        "api_key": api_key,
        "reply_to": reply_to,
    }


def _format_from_header(from_name: str, from_address: str) -> str:
    clean_name = from_name.replace('"', "").strip() or "Kairon"
    return f"{clean_name} <{from_address}>"


def build_otp_email_content(code: str, expires_minutes: int = 10) -> Dict[str, str]:
    """Builds subject, plain-text, and HTML verification email in Kairon's brand voice."""
    spaced_digits = " ".join(list(code))
    safe_digits = html.escape(spaced_digits)
    year = datetime.now(timezone.utc).year

    # Generic subject that never leaks the code
    subject = "Your Kairon verification code"

    text_body = (
        "KAIRON\n"
        "======\n\n"
        "Your Kairon verification code:\n\n"
        f"    {spaced_digits}\n\n"
        f"This code expires in {expires_minutes} minutes.\n\n"
        "Never share this code. Kairon will never ask for it.\n"
        "If you didn't request this, you can ignore this email.\n\n"
        "---\n"
        f"Kairon • Customer Retention Intelligence • {year}\n"
    )

    html_body = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your Kairon verification code</title>
</head>
<body style="margin:0;padding:0;background-color:#07130f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#133e31;line-height:1.6;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#07130f;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="540" cellspacing="0" cellpadding="0" border="0" style="max-width:540px;width:100%;background-color:#faf6f0;border:2px solid #164e3f;border-radius:18px;overflow:hidden;">
          <!-- Wordmark Header -->
          <tr>
            <td style="background-color:#0c1c16;padding:24px 32px;border-bottom:1.5px solid #164e3f;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <span style="font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:700;letter-spacing:-0.03em;color:#faf6f0;">Kairon<span style="color:#a855f7;">.</span></span>
                    <div style="font-size:10px;font-weight:600;letter-spacing:0.14em;color:#b7c9c0;text-transform:uppercase;margin-top:3px;">Customer Retention Intelligence</div>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;font-family:monospace;font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#e9d5ff;background-color:#581c87;border:1px solid #9333ea;border-radius:6px;padding:5px 10px;">Verification</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:34px 32px 26px;background-color:#faf6f0;">
              <h1 style="margin:0 0 12px;font-family:Georgia,'Times New Roman',serif;font-size:22px;font-weight:700;color:#0d2e23;letter-spacing:-0.02em;">Verify your email address</h1>
              <p style="margin:0 0 22px;font-size:14.5px;color:#1b4d3e;">Use the verification code below to complete your sign-in to <strong>Kairon</strong>.</p>

              <!-- 6-Digit Code Card -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#ffffff;border:1.5px solid #164e3f;border-radius:12px;margin:0 0 22px;">
                <tr>
                  <td align="center" style="padding:24px 20px;">
                    <div style="font-family:monospace;font-size:10.5px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#7e22ce;margin-bottom:10px;">Your Verification Code</div>
                    <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:34px;font-weight:700;letter-spacing:0.24em;color:#0d2e23;line-height:1.2;">{safe_digits}</div>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 12px;font-size:13.5px;color:#133e31;"><strong>This code expires in {expires_minutes} minutes.</strong></p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f3eadc;border-left:4px solid #9333ea;border-radius:8px;margin:16px 0 18px;">
                <tr>
                  <td style="padding:12px 16px;font-size:13px;color:#133e31;">
                    <strong>Never share this code. Kairon will never ask for it.</strong>
                  </td>
                </tr>
              </table>

              <p style="margin:0;font-size:13px;color:#245242;">If you didn't request this, you can ignore this email.</p>
            </td>
          </tr>

          <!-- Short Footer -->
          <tr>
            <td style="padding:18px 32px;background-color:#ede4d4;border-top:1px solid #dfceb7;text-align:center;font-size:11.5px;color:#245242;">
              Kairon &bull; Customer Retention Intelligence &bull; {year}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""

    return {
        "subject": subject,
        "text": text_body,
        "html": html_body,
    }


def _build_provider_request(
    cfg: Dict[str, str], to_email: str, content: Dict[str, str]
) -> tuple[str, Dict[str, str], Dict[str, Any]]:
    provider = cfg["provider"]
    from_header = _format_from_header(cfg["from_name"], cfg["from_address"])
    reply_to = cfg["reply_to"]

    if provider == "resend":
        payload: Dict[str, Any] = {
            "from": from_header,
            "to": [to_email],
            "subject": content["subject"],
            "text": content["text"],
            "html": content["html"],
        }
        if reply_to:
            payload["reply_to"] = reply_to
        headers = {
            "Authorization": f"Bearer {cfg['api_key']}",
            "Content-Type": "application/json",
        }
        return "https://api.resend.com/emails", headers, payload

    if provider == "brevo":
        payload = {
            "sender": {"name": cfg["from_name"], "email": cfg["from_address"]},
            "to": [{"email": to_email}],
            "subject": content["subject"],
            "textContent": content["text"],
            "htmlContent": content["html"],
        }
        if reply_to:
            payload["replyTo"] = {"email": reply_to}
        headers = {
            "api-key": cfg["api_key"],
            "Content-Type": "application/json",
        }
        return "https://api.brevo.com/v3/smtp/email", headers, payload

    if provider == "postmark":
        payload = {
            "From": from_header,
            "To": to_email,
            "Subject": content["subject"],
            "TextBody": content["text"],
            "HtmlBody": content["html"],
            "MessageStream": "outbound",
        }
        if reply_to:
            payload["ReplyTo"] = reply_to
        headers = {
            "X-Postmark-Server-Token": cfg["api_key"],
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        return "https://api.postmarkapp.com/email", headers, payload

    raise EmailDeliveryError(
        f"Unsupported email provider configured: {provider}. Use resend, brevo, or postmark."
    )


async def send_otp_email(
    to_email: str,
    code: str,
    expires_minutes: int = 10,
    transport: Optional[httpx.AsyncBaseTransport] = None,
) -> Dict[str, Any]:
    """Dispatches an OTP email asynchronously via the configured transactional provider."""
    cfg = get_mailer_config()
    env_mode = (os.getenv("ENV", "production") or "production").strip().lower()
    content = build_otp_email_content(code=code, expires_minutes=expires_minutes)

    if not cfg["api_key"]:
        if env_mode == "development":
            return {
                "delivered": False,
                "provider": cfg["provider"],
                "from_header": _format_from_header(cfg["from_name"], cfg["from_address"]),
                "mode": "dev_console",
                "message": "Development mode active; check server console for the verification code.",
            }
        raise EmailDeliveryError(
            "Email delivery service is temporarily unavailable. Please try again later."
        )

    url, headers, payload = _build_provider_request(cfg, to_email, content)

    try:
        async with httpx.AsyncClient(timeout=10.0, transport=transport) as client:
            resp = await client.post(url, headers=headers, json=payload)
    except httpx.HTTPError as exc:
        print(f"[KAIRON MAILER] Transactional provider network error ({cfg['provider']}): {type(exc).__name__}")
        raise EmailDeliveryError(
            "We couldn't reach our email provider right now. Please try again in a moment."
        ) from exc

    if resp.status_code >= 400:
        print(f"[KAIRON MAILER] Transactional provider rejected request ({cfg['provider']}): HTTP {resp.status_code}")
        raise EmailDeliveryError(
            "We couldn't send the verification email right now. Please try again in a moment."
        )

    provider_id = ""
    try:
        data = resp.json()
        provider_id = str(data.get("id") or data.get("messageId") or data.get("MessageID") or "")
    except Exception:
        provider_id = ""

    return {
        "delivered": True,
        "provider": cfg["provider"],
        "provider_id": provider_id,
        "from_header": _format_from_header(cfg["from_name"], cfg["from_address"]),
        "mode": "transactional_api",
        "message": "Verification email dispatched.",
    }
