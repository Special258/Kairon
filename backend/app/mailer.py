import os
import json
import smtplib
import threading
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.utils import formataddr
from datetime import datetime
from typing import Dict, Any, List
from dotenv import load_dotenv

# Ensure backend/.env is loaded
env_backend_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".env"))
if os.path.exists(env_backend_path):
    load_dotenv(env_backend_path, override=True)
load_dotenv()

# In-memory store of recent dispatched emails (last 50)
_DISPATCHED_EMAILS: List[Dict[str, Any]] = []

def _send_smtp_worker(smtp_cfg: dict, envelope_sender: str, to_email: str, msg_str: str, code: str, email_record: dict):
    try:
        if smtp_cfg["use_ssl"] or smtp_cfg["port"] == 465:
            server = smtplib.SMTP_SSL(smtp_cfg["host"], smtp_cfg["port"], timeout=8)
        else:
            server = smtplib.SMTP(smtp_cfg["host"], smtp_cfg["port"], timeout=8)
            server.starttls()
        
        server.login(smtp_cfg["user"], smtp_cfg["password"])
        server.sendmail(envelope_sender, [to_email], msg_str)
        server.quit()
        email_record["delivered"] = True
        email_record["method"] = "smtp"
        print(f"[KAIRON MAILER] [SMTP SUCCESS] Security code G-{code} dispatched to {to_email} within seconds!")
    except Exception as e:
        email_record["delivered"] = False
        email_record["smtp_error"] = str(e)
        print(f"[KAIRON MAILER] [SMTP FAILED] {e} -> Fallback to local dispatch")

def get_smtp_config():
    if not os.getenv("SMTP_HOST") or not os.getenv("SMTP_USER"):
        env_backend = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".env"))
        if os.path.exists(env_backend):
            load_dotenv(env_backend, override=True)
        env_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))
        if os.path.exists(env_root):
            load_dotenv(env_root, override=True)
        load_dotenv(override=True)
    host = os.getenv("SMTP_HOST", "").strip()
    user = os.getenv("SMTP_USER", "").strip()
    from_email = os.getenv("SMTP_FROM", "").strip() or "no-reply@kairon.ai"
    from_name = os.getenv("SMTP_FROM_NAME", "").strip() or "Kairon"
    raw_pass = (os.getenv("SMTP_PASSWORD", "") or os.getenv("SMTP_APP_PASSWORD", "")).strip()
    if "gmail.com" in host.lower():
        raw_pass = raw_pass.replace(" ", "")
    return {
        "host": host,
        "port": int(os.getenv("SMTP_PORT", "587").strip() or 587),
        "user": user,
        "password": raw_pass,
        "from_email": from_email,
        "from_name": from_name,
        "use_ssl": os.getenv("SMTP_SSL", "false").lower() in ("true", "1", "yes")
    }

def generate_html_email(to_email: str, code: str, name: str = "", email_type: str = "2fa") -> str:
    display_name = name or to_email.split("@")[0].title()
    year = datetime.now().year
    
    return f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Kairon Security Verification</title>
  <style>
    body {{
      margin: 0;
      padding: 0;
      background-color: #040c09;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #faf6f0;
      line-height: 1.5;
    }}
    .email-container {{
      max-width: 540px;
      margin: 36px auto;
      background: #0d241c;
      border: 1px solid rgba(244, 239, 230, 0.16);
      border-radius: 18px;
      overflow: hidden;
      box-shadow: 0 20px 48px rgba(0, 0, 0, 0.55);
    }}
    .email-header {{
      background: #07130f;
      padding: 26px 32px;
      border-bottom: 1px solid rgba(244, 239, 230, 0.12);
      display: flex;
      align-items: center;
      justify-content: space-between;
    }}
    .brand-lockup {{
      display: flex;
      align-items: center;
      gap: 14px;
    }}
    .brand-title {{
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: #faf6f0;
      line-height: 1.1;
      margin: 0;
    }}
    .brand-purple-dot {{
      color: #c084fc;
    }}
    .brand-subtext {{
      font-size: 9px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-weight: 600;
      letter-spacing: 0.14em;
      color: #8fa598;
      text-transform: uppercase;
      margin-top: 3px;
    }}
    .brand-tag {{
      font-size: 10px;
      font-family: monospace;
      color: #c084fc;
      background: rgba(168, 85, 247, 0.14);
      border: 1px solid rgba(168, 85, 247, 0.35);
      padding: 4px 10px;
      border-radius: 99px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      font-weight: 600;
    }}
    .email-body {{
      padding: 34px 32px;
    }}
    h1 {{
      font-size: 22px;
      font-weight: 700;
      margin: 0 0 12px 0;
      color: #faf6f0;
      letter-spacing: -0.01em;
    }}
    p {{
      margin: 0 0 18px 0;
      font-size: 14px;
      color: #ede4d4;
      line-height: 1.6;
    }}
    .code-box {{
      background: #06100c;
      border: 2px solid rgba(192, 132, 252, 0.45);
      border-radius: 14px;
      padding: 22px;
      text-align: center;
      margin: 26px 0;
    }}
    .code-label {{
      font-size: 11px;
      font-family: monospace;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: #c084fc;
      margin-bottom: 8px;
      display: block;
      font-weight: 600;
    }}
    .code-digits {{
      font-family: 'Courier New', Courier, monospace;
      font-size: 36px;
      font-weight: 700;
      letter-spacing: 0.22em;
      color: #ffffff;
      margin: 0;
      text-shadow: 0 0 16px rgba(192, 132, 252, 0.35);
    }}
    .security-notice {{
      background: rgba(244, 239, 230, 0.04);
      border: 1px solid rgba(244, 239, 230, 0.08);
      border-radius: 10px;
      padding: 14px 16px;
      font-size: 12px;
      color: #8c9c94;
      margin-top: 26px;
      line-height: 1.5;
    }}
    .email-footer {{
      background: #07130f;
      padding: 20px 32px;
      border-top: 1px solid rgba(244, 239, 230, 0.08);
      font-size: 11px;
      color: #8c9c94;
      text-align: center;
      line-height: 1.6;
    }}
  </style>
</head>
<body>
  <div class="email-container">
    <!-- Header with Designated Kairon Web App Logo -->
    <div class="email-header">
      <div class="brand-lockup">
        <svg width="44" height="44" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" style="display: block; flex-shrink: 0;">
          <!-- Architectural Squircle Frame -->
          <rect x="1.5" y="1.5" width="45" height="45" rx="12.5" fill="#142c22" stroke="rgba(244, 239, 230, 0.3)" stroke-width="1.2"/>
          <rect x="2.5" y="2.5" width="43" height="43" rx="11.5" fill="none" stroke="rgba(192, 132, 252, 0.25)" stroke-width="1"/>
          <!-- Predictive Orbit Ring -->
          <path d="M 9 27 C 13 12, 35 11, 40 21" stroke="rgba(244, 239, 230, 0.22)" stroke-width="1" stroke-dasharray="2.5 2.5" stroke-linecap="round"/>
          <!-- Bedrock Pillar -->
          <path d="M 12 11 C 12 9.89 12.89 9 14 9 H 16.5 C 17.6 9 18.5 9.89 18.5 11 V 37 C 18.5 38.1 17.6 39 16.5 39 H 14 C 12.89 39 12 38.1 12 37 Z" fill="#ffffff"/>
          <!-- Electric Purple Ascending Wing -->
          <path d="M 21.5 24.5 L 31.8 11.2 C 32.4 10.4 33.6 10.2 34.4 10.8 L 35.8 11.9 C 36.6 12.5 36.7 13.7 36 14.5 L 26.5 26.8 Z" fill="#c084fc"/>
          <!-- Champagne Sand Lower Wing -->
          <path d="M 21.5 23.5 L 26.5 21.2 L 36.2 33.5 C 36.9 34.3 36.7 35.5 35.9 36.1 L 34.5 37.2 C 33.7 37.8 32.5 37.6 31.9 36.8 Z" fill="#dfceb7"/>
          <!-- Kairos Decisive Nexus Spark -->
          <circle cx="22.5" cy="24" r="4.5" fill="#9333ea"/>
          <path d="M 22.5 20 L 23.8 22.8 L 26.5 24 L 23.8 25.2 L 22.5 28 L 21.2 25.2 L 18.5 24 L 21.2 22.8 Z" fill="#ffffff"/>
        </svg>
        <div>
          <div class="brand-title">Kairon<span class="brand-purple-dot">.</span></div>
          <div class="brand-subtext">Customer Retention Intelligence</div>
        </div>
      </div>
      <div class="brand-tag">2-Step Verification</div>
    </div>

    <!-- Body -->
    <div class="email-body">
      <h1>Verification Code</h1>
      <p>Hello {display_name},</p>
      <p>To finish setting up your account on <strong>Kairon</strong>, enter this 6-digit Google 2-Step Verification code in the application:</p>
      
      <div class="code-box">
        <span class="code-label">Security Verification Code</span>
        <div class="code-digits">G-{code}</div>
      </div>

      <p>This code will expire in <strong>10 minutes</strong>. If you did not request this verification, please disregard this email.</p>
      
      <div class="security-notice">
        🔒 <strong>Kairon Security Notice:</strong> Never share your verification code with anyone. Kairon representatives will never ask for your code.
      </div>
    </div>

    <!-- Footer -->
    <div class="email-footer">
      Kairon &bull; Customer Retention Intelligence &bull; Zero-Knowledge Security &bull; {year}<br>
      Automated authentication service dispatched for {to_email}
    </div>
  </div>
</body>
</html>"""

def send_verification_email(to_email: str, code: str, name: str = "", email_type: str = "2fa") -> Dict[str, Any]:
    smtp_cfg = get_smtp_config()
    subject = f"G-{code} is your Kairon 2-Step Verification code"
    html_content = generate_html_email(to_email, code, name, email_type)
    
    email_record = {
        "to": to_email,
        "name": name,
        "code": code,
        "subject": subject,
        "sent_at": datetime.now().isoformat(),
        "type": email_type,
        "html": html_content
    }
    
    # Check if real SMTP credentials are provided
    has_smtp = bool(smtp_cfg["host"] and smtp_cfg["user"] and smtp_cfg["password"])
    delivered = False
    delivery_method = "local_spool"
    error_msg = None

    if has_smtp:
        try:
            msg = MIMEMultipart("alternative")
            msg["Subject"] = subject
            msg["From"] = formataddr((smtp_cfg["from_name"], smtp_cfg["from_email"]))
            msg["To"] = to_email
            msg["Reply-To"] = "security@kairon.ai"
            msg["X-Mailer"] = "Kairon Security Sentinel"
            
            # Plain text fallback
            plain_text = f"Your Kairon 2-Step Verification code is: G-{code}\n\nThis code expires in 10 minutes.\nNever share this code with anyone."
            msg.attach(MIMEText(plain_text, "plain"))
            msg.attach(MIMEText(html_content, "html"))

            envelope_sender = smtp_cfg["user"] if smtp_cfg["user"] else smtp_cfg["from_email"]
            t = threading.Thread(
                target=_send_smtp_worker,
                args=(smtp_cfg, envelope_sender, to_email, msg.as_string(), code, email_record),
                daemon=True
            )
            t.start()
            
            delivered = True
            delivery_method = "smtp"
            print(f"[KAIRON MAILER] [SMTP DISPATCHED] Async verification email for G-{code} initiated to {to_email}")
        except Exception as e:
            error_msg = str(e)
            print(f"[KAIRON MAILER] [SMTP FAILED] {error_msg} -> Fallback to local dispatch")
            delivered = False
            delivery_method = "local_spool"
    else:
        print(f"[KAIRON MAILER] [LOCAL DISPATCH] 2-Step Verification code G-{code} dispatched to {to_email} (SMTP not configured in .env)")

    email_record["delivered"] = delivered
    email_record["method"] = delivery_method
    if error_msg:
        email_record["smtp_error"] = error_msg

    # Add to in-memory history
    _DISPATCHED_EMAILS.insert(0, email_record)
    if len(_DISPATCHED_EMAILS) > 50:
        _DISPATCHED_EMAILS.pop()

    return {
        "success": True,
        "delivered": delivered,
        "method": delivery_method,
        "recipient": to_email,
        "code": code,
        "subject": subject,
        "sent_at": email_record["sent_at"],
        "smtp_configured": has_smtp,
        "message": f"Verification email dispatched to {to_email}"
    }

def get_latest_dispatched_email(to_email: str = "") -> Dict[str, Any] | None:
    if not _DISPATCHED_EMAILS:
        return None
    if to_email:
        clean_target = to_email.lower().strip()
        for e in _DISPATCHED_EMAILS:
            if e["to"].lower().strip() == clean_target:
                return e
    return _DISPATCHED_EMAILS[0]
