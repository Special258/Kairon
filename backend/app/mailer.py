"""Transactional email delivery for Kairon verification codes.

Sends asynchronously over HTTPS using a transactional API provider
(Resend, Brevo, or Postmark) configured solely via environment variables.
Never uses personal SMTP accounts, personal email addresses, or Google branding.
Never logs, stores, or leaks plaintext verification codes in subjects or telemetry.
"""

import asyncio
import html
import os
import smtplib
from datetime import datetime, timezone
from email.message import EmailMessage
from typing import Any, Dict, Optional

import httpx
from dotenv import load_dotenv

_BACKEND_ENV_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".env"))
_ROOT_ENV_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))
if os.path.exists(_BACKEND_ENV_PATH):
    load_dotenv(_BACKEND_ENV_PATH, override=False)
if os.path.exists(_ROOT_ENV_PATH):
    load_dotenv(_ROOT_ENV_PATH, override=False)


class EmailDeliveryError(Exception):
    """Raised when the transactional email provider fails or is unreachable."""


def _mask_email_address(address: str) -> str:
    clean = (address or "").strip()
    if "@" not in clean:
        return ""
    local, domain = clean.split("@", 1)
    if len(local) <= 2:
        masked = local[0] + "*" * max(1, len(local) - 1) if local else "*"
    else:
        masked = f"{local[:2]}{'*' * min(5, len(local) - 2)}{local[-1]}"
    return f"{masked}@{domain}"


def get_mailer_config() -> Dict[str, str]:
    """Reads transactional API and SMTP email configuration purely from environment variables."""
    provider = (os.getenv("EMAIL_PROVIDER", "resend") or "resend").strip().lower()
    domain = (os.getenv("EMAIL_DOMAIN", "yourdomain.com") or "yourdomain.com").strip().lower()
    from_name = (os.getenv("EMAIL_FROM_NAME", "Kairon") or "Kairon").strip()
    smtp_user = (os.getenv("SMTP_USER", "") or "").strip()
    smtp_password = (os.getenv("SMTP_PASSWORD", "") or "").replace(" ", "").strip()
    smtp_host = (os.getenv("SMTP_HOST", "smtp.gmail.com") or "smtp.gmail.com").strip()
    smtp_port = (os.getenv("SMTP_PORT", "587") or "587").strip()
    default_from = smtp_user.lower() if (provider in ("smtp", "gmail") or (smtp_user and smtp_password)) else f"no-reply@{domain}"
    from_address = (os.getenv("EMAIL_FROM_ADDRESS", "") or default_from).strip().lower()
    api_key = (os.getenv("EMAIL_API_KEY", "") or "").strip()
    reply_to = (os.getenv("EMAIL_REPLY_TO", "") or "").strip()
    return {
        "provider": provider,
        "domain": domain,
        "from_name": from_name,
        "from_address": from_address,
        "api_key": api_key,
        "reply_to": reply_to,
        "smtp_host": smtp_host,
        "smtp_port": smtp_port,
        "smtp_user": smtp_user,
        "smtp_password": smtp_password,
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


def get_mailer_delivery_status() -> Dict[str, Any]:
    """Returns non-secret live status of OTP email dispatch & Google OAuth configuration."""
    cfg = get_mailer_config()
    live_smtp = bool(cfg["smtp_user"] and cfg["smtp_password"])
    live_api = bool(cfg["api_key"])
    google_client_id = (os.getenv("GOOGLE_CLIENT_ID", "") or "").strip()

    if cfg["provider"] in ("smtp", "gmail") or (not live_api and live_smtp):
        mode = "smtp_tls" if live_smtp else "dev_console"
        provider_label = "smtp"
        sender = cfg["smtp_user"] if live_smtp else cfg["from_address"]
    else:
        mode = "transactional_api" if live_api else "dev_console"
        provider_label = cfg["provider"]
        sender = cfg["from_address"]

    return {
        "email_configured": bool(live_smtp or live_api),
        "delivery_mode": mode,
        "provider": provider_label,
        "sender_masked": _mask_email_address(sender) if (live_smtp or live_api) else "",
        "smtp_host": cfg["smtp_host"] if live_smtp else "",
        "google_oauth_configured": bool(google_client_id),
        "google_client_id": google_client_id,
    }


def _send_via_smtp_sync(cfg: Dict[str, str], to_email: str, content: Dict[str, str]) -> None:
    """Synchronous SMTP dispatch supporting STARTTLS (587) and SSL (465)."""
    from_addr = cfg["from_address"]
    if (
        "@" not in from_addr
        or from_addr.endswith("@yourdomain.com")
        or from_addr.endswith("@kairon.local")
    ):
        from_addr = cfg["smtp_user"]

    msg = EmailMessage()
    msg["Subject"] = content["subject"]
    msg["From"] = _format_from_header(cfg["from_name"], from_addr)
    msg["To"] = to_email
    if cfg["reply_to"]:
        msg["Reply-To"] = cfg["reply_to"]
    msg.set_content(content["text"])
    msg.add_alternative(content["html"], subtype="html")

    port = int(cfg["smtp_port"] or "587")
    host = cfg["smtp_host"] or "smtp.gmail.com"
    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=12) as server:
            server.login(cfg["smtp_user"], cfg["smtp_password"])
            server.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=12) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(cfg["smtp_user"], cfg["smtp_password"])
            server.send_message(msg)


async def send_otp_email(
    to_email: str,
    code: str,
    expires_minutes: int = 10,
    transport: Optional[httpx.AsyncBaseTransport] = None,
) -> Dict[str, Any]:
    """Dispatches an OTP email asynchronously via configured SMTP or transactional API provider."""
    cfg = get_mailer_config()
    env_mode = (os.getenv("ENV", "production") or "production").strip().lower()
    content = build_otp_email_content(code=code, expires_minutes=expires_minutes)

    use_smtp = (cfg["provider"] in ("smtp", "gmail")) or (
        not cfg["api_key"] and bool(cfg["smtp_user"]) and bool(cfg["smtp_password"])
    )
    if use_smtp:
        if not cfg["smtp_user"] or not cfg["smtp_password"]:
            if env_mode == "development":
                return {
                    "delivered": False,
                    "provider": "smtp",
                    "from_header": _format_from_header(cfg["from_name"], cfg["from_address"]),
                    "mode": "dev_console",
                    "message": "Development mode active; check server console for the verification code.",
                }
            raise EmailDeliveryError(
                "SMTP credentials are not configured on the server. Please contact support."
            )
        try:
            await asyncio.to_thread(_send_via_smtp_sync, cfg, to_email, content)
        except smtplib.SMTPAuthenticationError as exc:
            print(
                "[KAIRON MAILER] SMTP authentication failed — check SMTP_USER and 16-char Gmail App Password (2-Step Verification required)."
            )
            raise EmailDeliveryError(
                "Gmail SMTP rejected the sender credentials. Enable 2-Step Verification and set a 16-char Google App Password in SMTP_PASSWORD."
            ) from exc
        except Exception as exc:
            print(f"[KAIRON MAILER] SMTP dispatch error: {type(exc).__name__}")
            raise EmailDeliveryError(
                "We couldn't deliver the verification email via SMTP. Check sender credentials and try again."
            ) from exc
        return {
            "delivered": True,
            "provider": "smtp",
            "from_header": _format_from_header(cfg["from_name"], cfg["smtp_user"]),
            "mode": "smtp_tls",
            "message": "Verification email dispatched.",
        }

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
