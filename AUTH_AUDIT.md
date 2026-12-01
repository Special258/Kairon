# Kairon Authentication & Email Security Audit (`AUTH_AUDIT.md`)

**Audit Date:** 2026-12-01  
**Scope:** End-to-end authentication, OTP generation/verification, email dispatch, session management, and secret hygiene across `backend/` and `frontend/`.

---

## Executive Summary

A full code audit of the authentication and verification email flows identified **critical security and branding failures**:
1. **Personal Email / Google Sender Exposure:** Verification emails are dispatched via personal Gmail SMTP (`smtp.gmail.com` authenticated as `jalpatel798@gmail.com`) and contain explicit Google Account / `G-` 2-Step Verification branding in both the backend template and frontend modal.
2. **Untrusted Client-Side OTP Generation (`Math.random()`):** Verification codes are generated in browser React code using non-cryptographic `Math.random()`, transmitted to the backend, stored in plaintext, returned in API responses, logged to stdout, and validated purely on the client.
3. **Broken Session & Route Protection:** Backend endpoints fall back to anonymous/static dev tokens (`ALLOW_DEV_ANONYMOUS=true`, `"local-session-token"`), and authentication is simulated in browser `localStorage` without cryptographic session verification or server-side logout revocation.

---

## Step 1.1 — Where Email Is Sent & Why Personal Address / Google Appears

### Call Sites & Transport
1. **Frontend Trigger:**
   - `frontend/src/App.tsx:185` (`handleResend2FACode`) and `frontend/src/App.tsx:288` (`submit`) call `sendVerificationEmail(email, code, name)`.
   - `frontend/src/services/api.ts:221-235` (`sendVerificationEmail`) sends `POST /api/auth/send-verification-email` with client-supplied `{ email, code, name, email_type }`.
2. **Backend Endpoint & Mailer:**
   - `backend/app/main.py:210-219` (`@app.post("/api/auth/send-verification-email")`) forwards `req.email`, `req.code`, and `req.name` to `send_verification_email(...)`.
   - `backend/app/mailer.py:21-39, 280-310` uses Python `smtplib.SMTP` / `smtplib.SMTP_SSL` in a daemon `threading.Thread` (`_send_smtp_worker`).
3. **Environment Configuration Causing Personal Address Exposure:**
   - Root `.env` and `backend/.env` (lines 4–10):
     ```env
     SMTP_HOST=smtp.gmail.com
     SMTP_PORT=587
     SMTP_USER=jalpatel798@gmail.com
     SMTP_PASSWORD=xjlx zlda fsmg ynqu
     SMTP_FROM=no-reply@kairon.ai
     SMTP_FROM_NAME=Kairon
     ```
   - **Root Cause 1 (Envelope Sender):** `backend/app/mailer.py:294` explicitly sets `envelope_sender = smtp_cfg["user"] if smtp_cfg["user"] else smtp_cfg["from_email"]`, passing `jalpatel798@gmail.com` as the SMTP `MAIL FROM`.
   - **Root Cause 2 (Gmail SMTP Header Rewrite):** When authenticating to `smtp.gmail.com` as `jalpatel798@gmail.com`, Gmail rejects or silently overwrites unverified `From:` addresses (`no-reply@kairon.ai`) with the authenticated Gmail account (`jalpatel798@gmail.com`), exposing the owner's personal Gmail address and routing through Google's personal mail infrastructure.
   - **Root Cause 3 (Hardcoded Google Branding & `G-` Prefix):**
     - `backend/app/mailer.py:236`: `"enter this 6-digit Google 2-Step Verification code"`
     - `backend/app/mailer.py:240, 261, 290`: Prefixes OTP codes with Google's proprietary `G-` (`G-{code}`).
     - `frontend/src/App.tsx:1218-1259, 1272, 1352`: Renders the 4-color Google logo SVG, `"Google Account"`, `"Google sent a 6-digit verification code to:"`, `"G-"` input prefix, and `"Google 2-Step Verification protects..."`.

---

## Step 1.2 — Where Verification Codes Are Generated

1. **`frontend/src/App.tsx:181`** (`handleResend2FACode`):
   ```ts
   const newCode = Math.floor(100000 + Math.random() * 900000).toString();
   ```
2. **`frontend/src/App.tsx:273`** (`submit` during signup):
   ```ts
   const code = Math.floor(100000 + Math.random() * 900000).toString();
   ```
   - **Flaw:** Uses browser `Math.random()`, which is NOT cryptographically secure (CSPRNG), never generates codes in the range `000000`–`099999` (reducing entropy to 900,000 combinations instead of 1,000,000), and is generated **on the client** rather than the server. An attacker can read `twoFactorGeneratedCode` in memory/devtools or skip sending an email entirely.
3. **Hardcoded / Fallback Credentials Found Elsewhere:**
   - `frontend/src/services/auth.ts:72` & `frontend/src/App.tsx:266, 321`: Security PIN defaults silently to `'1234'`.
   - `frontend/src/services/auth.ts:40`: Demo user `'demo@kairon.io'` with hardcoded plaintext password `'kairon2026'` and PIN `'1234'`.
   - `frontend/src/services/auth.ts:281, 345, 485`: Returns hardcoded static string `'local-session-token'`.
   - `backend/app/security.py:39`: Accepts static hardcoded bearer strings `("local-session-token", "demo-session-token", "dev-demo-token", "test-token")` or any token prefixed with `local-`, `demo-`, `user-`.

---

## Step 1.3 — Resend Behavior, Code Lifecycle, Storage, Logging & Response Leaks

| Check | Current Finding | Severity |
| :--- | :--- | :--- |
| **Invalidation on Resend** | `handleResend2FACode` (`App.tsx:179-189`) only updates local React state. Old codes are not tracked or invalidated on the server. | Critical |
| **Uniqueness / Repeat Codes** | Client-side `Math.random()` with 900k range; no server tracking or challenge invalidation. | High |
| **Plaintext Storage** | Stored in plaintext in React state (`twoFactorGeneratedCode`, `App.tsx:157`) and in-memory `_DISPATCHED_EMAILS` (`mailer.py:19, 267`). Never hashed with HMAC/SHA-256. | Critical |
| **Logging of Plaintext Code** | Printed verbatim to stdout in `backend/app/mailer.py:34`, `304`, and `311` (e.g., `Security code G-{code} dispatched`). | Critical |
| **Subject Line Leak** | `backend/app/mailer.py:261`: `subject = f"G-{code} is your Kairon 2-Step Verification code"` leaks the code in lock-screen/notification previews. | Medium |
| **API Response Leak** | `POST /api/auth/send-verification-email` (`mailer.py:328`) returns `"code": code` in JSON. Furthermore, `GET /api/auth/latest-email` (`main.py:221-234`) is **completely unauthenticated** and returns `"code": data["code"]` for any email! | Critical |

---

## Step 1.4 — Other Authentication & Session Flaws

1. **Client-Side OTP Verification (No Server Enforcement):**  
   `handleVerify2FA` (`App.tsx:194-195`) only compares `cleanInput !== twoFactorGeneratedCode` in React memory. The backend never verifies OTP ownership before granting API access.
2. **No Expiry Enforcement:**  
   The email claims *"This code will expire in 10 minutes"*, but neither frontend nor backend checks expiry timestamps (`twoFactorCountdown = 45` only gates the Resend button).
3. **No Brute-Force Attempt Lockout:**  
   Users can submit unlimited wrong OTP guesses without lockout or invalidation.
4. **No Rate Limiting or Cooldown on OTP Requests:**  
   `POST /api/auth/send-verification-email` has no 60s resend cooldown and no per-email hourly limit (only global 120 req/min IP middleware). Worse, because it takes an arbitrary `code` from the caller, it acts as an open email-sending relay.
5. **No Server-Side Email Normalization / Validation:**  
   Frontend only checks `includes('@') && includes('.')`; backend `SendEmailRequest` uses raw `str` with no RFC normalization/regex validation.
6. **Authentication Bypass (`ALLOW_DEV_ANONYMOUS` & Static Tokens):**  
   `backend/app/security.py:25` defaults `ALLOW_DEV_ANONYMOUS` to `"true"`, allowing completely unauthenticated requests to pass `require_user` on protected routes (`/api/customers`, `/api/predict`, `/api/accounts`, etc.). `GET /api/reviews` (`main.py:196`) has no auth dependency at all.
7. **Insecure Client-Side User Store & Sessions:**  
   `frontend/src/services/auth.ts` stores registered users with **plaintext passwords and PINs** in `localStorage` (`kairon_registered_accounts`), issues fake sessions in `localStorage`, and has no server-side session table, `HttpOnly` cookies, JWT signing, or server-side `/api/auth/logout` revocation.
8. **User Enumeration:**  
   `auth.ts:68, 110, 114, 141` returns distinct error messages revealing whether an email is already registered (`"An account with email ... already exists"`, `"No account found for ..."`, vs `"Incorrect password"`).
9. **Personal Credentials in `.env` Files:**  
   Root `.env` and `backend/.env` contain personal `SMTP_USER=jalpatel798@gmail.com` and `SMTP_PASSWORD=xjlx zlda fsmg ynqu`.  
   *(Git history check via `git log -S` and `git log --all -- "**/.env"` confirmed `.env` and `backend/.env` were never committed to git thanks to `.gitignore`, though the Gmail App Password should still be revoked/rotated.)*
