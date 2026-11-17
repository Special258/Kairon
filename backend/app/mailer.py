import os
import json
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.utils import formataddr
from datetime import datetime
from typing import Dict, Any, List

# In-memory store of recent dispatched emails (last 50)
_DISPATCHED_EMAILS: List[Dict[str, Any]] = []

def get_smtp_config():
    host = os.getenv("SMTP_HOST", "").strip()
    user = os.getenv("SMTP_USER", "").strip()
    from_email = os.getenv("SMTP_FROM", "").strip()
    if not from_email or "gmail.com" in host.lower():
        from_email = user or "security@kairon.ai"
    raw_pass = (os.getenv("SMTP_PASSWORD", "") or os.getenv("SMTP_APP_PASSWORD", "")).strip()
    if "gmail.com" in host.lower():
        raw_pass = raw_pass.replace(" ", "")
    return {
        "host": host,
        "port": int(os.getenv("SMTP_PORT", "587").strip() or 587),
        "user": user,
        "password": raw_pass,
        "from_email": from_email,
        "from_name": os.getenv("SMTP_FROM_NAME", "Kairon Security").strip() or "Kairon Security",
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
      background-color: #050e0b;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #faf6f0;
      line-height: 1.5;
    }}
    .email-container {{
      max-width: 520px;
      margin: 40px auto;
      background: #0d241c;
      border: 1px solid rgba(244, 239, 230, 0.16);
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45);
    }}
    .email-header {{
      background: #07130f;
      padding: 24px 32px;
      border-bottom: 1px solid rgba(244, 239, 230, 0.1);
      display: flex;
      align-items: center;
      gap: 12px;
    }}
    .brand-title {{
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: #faf6f0;
    }}
    .brand-purple-dot {{
      color: #c084fc;
    }}
    .brand-tag {{
      font-size: 10px;
      font-family: monospace;
      color: #c084fc;
      background: rgba(168, 85, 247, 0.15);
      border: 1px solid rgba(168, 85, 247, 0.35);
      padding: 2px 8px;
      border-radius: 99px;
      margin-left: auto;
      text-transform: uppercase;
      letter-spacing: 0.08em;
    }}
    .email-body {{
      padding: 32px;
    }}
    h1 {{
      font-size: 22px;
      font-weight: 700;
      margin: 0 0 12px 0;
      color: #faf6f0;
    }}
    p {{
      margin: 0 0 18px 0;
      font-size: 14px;
      color: #ede4d4;
      line-height: 1.6;
    }}
    .code-box {{
      background: #07130f;
      border: 2px solid rgba(192, 132, 252, 0.45);
      border-radius: 12px;
      padding: 20px;
      text-align: center;
      margin: 24px 0;
    }}
    .code-label {{
      font-size: 11px;
      font-family: monospace;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #c084fc;
      margin-bottom: 6px;
      display: block;
    }}
    .code-digits {{
      font-family: 'Courier New', Courier, monospace;
      font-size: 32px;
      font-weight: 700;
      letter-spacing: 0.25em;
      color: #ffffff;
      margin: 0;
    }}
    .security-notice {{
      background: rgba(244, 239, 230, 0.04);
      border: 1px solid rgba(244, 239, 230, 0.08);
      border-radius: 10px;
      padding: 14px;
      font-size: 12px;
      color: #8c9c94;
      margin-top: 24px;
    }}
    .email-footer {{
      background: #07130f;
      padding: 20px 32px;
      border-top: 1px solid rgba(244, 239, 230, 0.08);
      font-size: 11px;
      color: #8c9c94;
      text-align: center;
    }}
  </style>
</head>
<body>
  <div class="email-container">
    <div class="email-header">
      <div class="brand-title">Kairon<span class="brand-purple-dot">.</span></div>
      <div class="brand-tag">2-Step Verification</div>
    </div>
    <div class="email-body">
      <h1>Verification Code</h1>
      <p>Hello {display_name},</p>
      <p>To finish setting up your account on <strong>Kairon</strong>, enter this 6-digit Google 2-Step Verification code:</p>
      
      <div class="code-box">
        <span class="code-label">Security Verification Code</span>
        <div class="code-digits">G-{code}</div>
      </div>

      <p>This code will expire in <strong>10 minutes</strong>. If you did not request this verification, please disregard this email.</p>
      
      <div class="security-notice">
        🔒 <strong>Kairon Security Alert:</strong> Never share your verification code with anyone. Kairon representatives will never ask for your code.
      </div>
    </div>
    <div class="email-footer">
      Kairon Customer Retention Intelligence &bull; AES-256-GCM Zero-Knowledge Security &bull; {year}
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
            
            # Plain text fallback
            plain_text = f"Your Kairon 2-Step Verification code is: G-{code}\n\nThis code expires in 10 minutes.\nNever share this code with anyone."
            msg.attach(MIMEText(plain_text, "plain"))
            msg.attach(MIMEText(html_content, "html"))

            if smtp_cfg["use_ssl"] or smtp_cfg["port"] == 465:
                server = smtplib.SMTP_SSL(smtp_cfg["host"], smtp_cfg["port"], timeout=10)
            else:
                server = smtplib.SMTP(smtp_cfg["host"], smtp_cfg["port"], timeout=10)
                server.starttls()
            
            server.login(smtp_cfg["user"], smtp_cfg["password"])
            server.sendmail(smtp_cfg["from_email"], [to_email], msg.as_string())
            server.quit()
            
            delivered = True
            delivery_method = "smtp"
            print(f"[KAIRON MAILER] [SMTP SUCCESS] Successfully sent verification email with code G-{code} to {to_email}")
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
