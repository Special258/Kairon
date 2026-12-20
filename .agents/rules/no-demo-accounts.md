# Project Memory: No Demo User Accounts

- **Never** create, seed, auto-populate, display, or reference a demo user account (`demo@kairon.io`, "Quick Demo Sign-In", `Demo Executive`, or any synthetic demo login) anywhere in this workspace (`frontend/`, `backend/`, `.env`, `localStorage`, SQLite seeds, or test scripts).
- Always implement and test real user registration, password/PIN login, Google/Gmail authorization, and email OTP verification flows using isolated test fixtures or ephemeral accounts that clean up after themselves.
