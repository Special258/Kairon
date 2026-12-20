# Kairon Codebase & Product Audit (`AUDIT.md`)

**Date:** 2026-12-01  
**Scope:** Full-stack audit of Kairon (Page 1 Landing/Auth, Page 2 Dashboard, ML Backend, State Sync, Security, UI/Design System, Tooling).  
**Out of Scope (per directive):** Google Auth, Email OTP (`mailer.py`, `auth_service.py` OTP paths), and email-sending code.

---

## 1. Project Tree

*(Excludes `node_modules/`, `.git/`, `__pycache__/`, `.pytest_cache/`, `dist/`.)*

```text
./
  .env
  .env.example
  .gitignore
  AUTH_AUDIT.md
  DEPLOYMENT.md
  KAIRON_PROJECT_REPORT.md
  PRODUCTION_TESTING_REPORT.md
  README.md
  Screenshot 2026-11-15 132457.png
  docker-compose.yml
  package-lock.json
  package.json
  render.yaml
  start.js
  backend/
    .env
    .env.example
    .gitignore
    Dockerfile
    __init__.py
    kairon.db (+ -shm, -wal)
    requirements.txt
    app/
      __init__.py
      assistant.py
      auth_service.py
      data_generator.py
      database.py
      dataset.csv
      mailer.py
      main.py
      model_trainer.py
      predictor.py
      sample_enterprise_cohort.csv
      schemas.py
      security.py
      static_build/              # Prebuilt SPA assets (currently holds 56 accumulated asset files)
        icon-192.svg, icon-512.svg, index.html, manifest.webmanifest, sw.js
        assets/ (56 stale + current .js/.css chunks)
    models/
      best_model.joblib
      metadata.json
      preprocessor.joblib
    tests/
      live_system_check.py
      test_api.py
      test_auth_otp.py
  frontend/
    .env
    .env.example
    .gitignore
    Dockerfile
    index.html
    nginx.conf
    package-lock.json
    package.json
    postcss.config.js
    tailwind.config.js
    tsconfig.json
    tsconfig.node.json
    vercel.json
    vite.config.ts
    public/
      icon-192.svg, icon-512.svg, manifest.webmanifest, sw.js
    src/
      App.tsx                    # Monolithic 4,627-line file containing Page 1 + all Page 2 views
      index.css                  # 9,850-line stylesheet (257 KB, 944 !important overrides)
      main.tsx
      vite-env.d.ts
      components/
        AIAssistantDrawer.tsx
        CommandPalette.tsx
        KaironLogo.tsx
        PlatformTourModal.tsx
        Toast.tsx
      services/
        api.ts
        auth.ts
        e2ee.ts
        fallbackModel.ts
        userData.ts
      types/
        index.ts
      utils/
        crypto.ts                # Dead/unimported module
        geoTime.ts
  supabase/
    migrations/
      001_user_data.sql
      002_enterprise_schema.sql
```

---

## 2. Features & End-to-End Data Flow (`Component -> Hook/Service -> API -> Model`)

### Page 1: Landing & Sign-In (`AuthScreen` in `frontend/src/App.tsx:128-1550`)
| Feature | UI Component / State | Client Service | Backend API / Store | Notes |
|---|---|---|---|---|
| **Value Prop & Sentinel Rail** | `AuthScreen` (`App.tsx:414-626`) | None (hardcoded `liveTelemetryNodes`, `editorialNavs`) | None | Hardcoded `$1.84M ARR Guard`, `98.4% ROC-AUC`, `12ms Latency` pills and static decorative spline SVG. |
| **Sign In (Password & PIN)** | `AuthScreen.submit` (`App.tsx:396-419`) -> `KaironAppInner.login` (`App.tsx:4221-4259`) | `loginWithBackendPassword` (`api.ts:294-309`) | `POST /api/auth/login` (`main.py:276-288`) -> `authenticate_with_password` (`auth_service.py:482-525`) | Sets `HttpOnly` JWT cookie + mirrors `localStorage` via `saveLocalSession`. |
| **Forgot Password Modal** | `AuthScreen` (`App.tsx:450-528, 1218-1370`) | `findRegisteredUser`, `resetUserPassword` (`auth.ts:72-177`) | **None (Client-only)** | Mutates browser `localStorage` (`kairon_registered_accounts`) only; does NOT update backend SQLite `users` password hashes and uses client-side email lookup without OTP verification. |
| **Quick Demo Sign-In** | `AuthScreen` (`App.tsx:988-1005`) | Calls `onAuth` -> `loginWithBackendPassword` | `POST /api/auth/login` | Uses hardcoded demo credentials (`demo@kairon.io` / `kairon2026` / `1234`). |
| **Out of Scope Flows** | Email OTP modal (`showOtpModal`) & Google Chooser (`showGoogleModal`) | `requestOtpCode`, `verifyOtpCode`, `syncGoogleUser` | `/api/auth/otp/*` | Out of scope for Phase 2–3 edits; left untouched. |

### Page 2: Main Dashboard (`KaironAppInner` in `frontend/src/App.tsx:4117-4623`)
*Note: There are no custom React hooks or server-state cache layers (e.g., TanStack Query). All state lives inside `KaironAppInner` or local `useState` inside individual page components.*

| View / Feature | Component | Client Service / Fallback | Backend API | Underlying ML / DB Layer |
|---|---|---|---|---|
| **Session Boot** | `KaironAppInner` `useEffect` (`App.tsx:4148-4161`) | `fetchCurrentAuthUser` (`api.ts:311-321`) | `GET /api/auth/me` (`main.py:291-301`) | `require_user` checks `kairon_session` cookie vs SQLite `user_sessions`. |
| **Overview (`overview`)** | `Overview` (`App.tsx:1726-2301`) | Reads `workspaceAccounts` state loaded **only once** at mount from `localStorage` (`loadWorkspaceAccounts()`, `userData.ts:87-94`). Zero API fetch! | **None** | Displays hardcoded fallback KPIs (`$1,840,000`, `$284,600`, `24 accounts`, `91.4%`), fake SVG trend chart, fake bar chart (`[45,59,...]`), and fake `todaysFocusAccounts` when `workspaceAccounts` is empty. |
| **Account Scorer (`scorer`)** | `Scorer` (`App.tsx:2305-2547`) | `predictCustomer` (`api.ts:60-72`) -> silent fallback `calculateLocalPrediction` (`fallbackModel.ts:6-197`) -> `saveWorkspaceAccount` (`userData.ts:96-118`) | `POST /api/predict` (`main.py:345-355`) -> `POST /api/accounts` (`main.py:513-518`) | `predict_single` (`predictor.py:255-312`) runs `preprocessor.joblib` + `best_model.joblib` (`LogisticRegression`), plus heuristic `calculate_local_impacts` and rule-based `generate_retention_playbook`. |
| **What-If Simulator (`whatif`)** | `WhatIf` (`App.tsx:2549-2817`) | `simulateWhatIf` (`api.ts:74-88`) -> silent fallback `calculateLocalSimulation` (`fallbackModel.ts:199-232`) | `POST /api/simulate` (`main.py:357-362`) | `simulate_what_if` (`predictor.py:314-341`) calls `predict_single` twice (`baseline` vs `simulated`). |
| **Cohorts & Accounts (`customers`)** | `Customers` (`App.tsx:3024-3338`) | `uploadBatchCSV` (`api.ts:90-104`), `loadEnterpriseSampleCohort` (`api.ts:106-114` -> fallback `getEnterpriseSampleBatch`), `downloadCohortTemplate` (`api.ts:116-126`) | `POST /api/predict/batch`, `POST /api/cohort/load-enterprise-sample`, `GET /api/cohort/template` | `predict_batch_df` (`predictor.py:455-516`) imputes missing columns silently and calls `save_accounts_batch` to SQLite `accounts`. Frontend updates `batch` state only — does NOT sync `workspaceAccounts` from DB! |
| **Team Reviews (`reviews`)** | `Reviews` (`App.tsx:3340-3662`) | `loadReviewAccounts`, `saveReviewAccount`, `deleteReviewAccount`, `loadReviewNotes`, `addReviewNote` (`userData.ts:125-363`) + `e2ee` (`e2ee.ts`) | `POST /api/reviews/{id}/notes` (fire-and-forget; `GET /api/reviews` returns hardcoded `[]`) | Review queue lives **only in `localStorage`** (`kairon_review_accounts`); notes stored encrypted with client-side WebCrypto AES-256-GCM in both `localStorage` and SQLite `review_notes`. |
| **Model Diagnostics (`model`)** | `ModelDiagnostics` (`App.tsx:2819-3022`) | `fetchModelMetrics` (`api.ts:34-40` -> fallback `getLocalModelMetrics` `fallbackModel.ts:296-330`) | `GET /api/model/metrics` (`main.py:182-185`) | Serves `backend/models/metadata.json` (`Logistic Regression v1.0.0`, `roc_auc: 0.984`, `test_samples: 700` despite UI copy saying `7,043`). |
| **AI Copilot Drawer** | `AIAssistantDrawer.tsx` | `resolveCustomerProblem` (`api.ts:144-156`) -> `addReviewNote` | `POST /api/ai/resolve` | Rule-based `resolve_customer_issue` (`assistant.py:38-249`) returns templated email drafts and simulated overrides. |
| **Profile & Settings** | `Profile` & `SettingsPage` (`App.tsx:3665-4081`) | `setStoredWorkspaceName`, `setStoredCustomUsername`, `deleteRegisteredUser`, `deleteBackendAccount`, `e2ee` | `POST /api/workspace`, `DELETE /api/auth/account` | Workspace name saved to SQLite `workspace_settings` + `localStorage`; theme state (`theme`) is React-only and visually inert due to CSS overrides. |

---

## 3. Complete Inventory of Demo Users, Demo Credentials, Seeded Accounts & Sample Data

1. **Frontend UI (`frontend/src/App.tsx`)**:
   - Lines `988–1005`: **"Quick Demo Sign-In (demo@kairon.io)"** button with hardcoded credentials (`demo@kairon.io`, password `kairon2026`, PIN `1234`, name `Demo Executive`, workspace `Demo Retention Studio`).
   - Lines `1938–1967`: Hardcoded fallback KPI metrics (`$1,840,000`, `$284,600`, `24 accounts`, `91.4%`, `"4 accounts exposed"`).
   - Lines `1810–1852`: Hardcoded fallback `todaysFocusAccounts` (`ACC-8491` Apex Cloud Logistics, `ACC-5120` Meridian Global Health, `ACC-3941` Vanguard FinTech Labs, `ACC-7703` Kinetic Data Systems).
   - Lines `1750, 1855–1881, 2208–2240, 2257–2268`: Hardcoded static trend SVG paths, static weekly bars `[45, 59, ...]`, `isBenchmark` counts (`2,481`, `1,486`, `622`, `291`, `82`), and hardcoded `+14.2% healthy signals`.
   - Lines `1683`: Topbar hardcodes `ROC-AUC: 0.984` instead of reading live `/api/model/metrics`.
   - Lines `3708, 3930–3945`: UI text referencing "demo account" in `Profile` and `SettingsPage` Danger Zone.
2. **Frontend Auth Service (`frontend/src/services/auth.ts`)**:
   - Line `13`: `LEGACY_DEMO_KEY = 'kairon_demo_user'`.
   - Lines `33–47`: `getRegisteredUsers()` auto-seeds `demo@kairon.io` (`password: 'kairon2026'`, `securityPin: '1234'`, `Demo Executive`, `Demo Retention Studio`) whenever `localStorage` key `kairon_registered_accounts` is `null`.
   - Lines `225, 237, 243, 304, 307–325`: Legacy exports `DemoUser`, `getDemoUser`, `isDemoSession`, `signInDemo` and fallback `"member@workspace.io"` / `"Enterprise Workspace"` (`App.tsx:4287`).
3. **Frontend User Data & Fallback Model (`frontend/src/services/userData.ts`, `fallbackModel.ts`)**:
   - `userData.ts:1, 187–197, 229, 248, 271, 314, 338`: Imports/uses `isDemoSession()` and `getDemoUser()` to skip Supabase calls; defaults `workspace-user-001` / `lead@workspace.io`.
   - `fallbackModel.ts:234–330`: `getEnterpriseSampleBatch()` contains 25 hardcoded mock accounts (starting with `Stripe Payments Infra`, `Apex Cloud Logistics`, etc.), and `getLocalModelMetrics()` claims `"Kairon Gradient Boosted Sentinel"` `v2.4.0-sentinel` with mocked confusion matrix / ROC points.
4. **Backend (`backend/app/auth_service.py`, `backend/app/main.py`, `backend/kairon.db`, `backend/app/sample_enterprise_cohort.csv`)**:
   - `auth_service.py:124–152, 491`: `ensure_demo_account_seeded()` inserts `user-demo-001` / `demo@kairon.io` (`kairon2026` / PIN `1234`) into SQLite `users` when `SEED_DEMO_USER=true`.
   - `main.py:59`: Calls `ensure_demo_account_seeded()` in FastAPI `lifespan`.
   - `backend/kairon.db`: Currently contains the seeded `demo@kairon.io` row in `users` (created during testing).
   - `backend/app/sample_enterprise_cohort.csv` + `POST /api/cohort/load-enterprise-sample` (`main.py:427-476`): Sample CSV endpoint and file (distinct from demo auth, should be clearly labeled `"Sample data"` if retained).
5. **Environment Files**:
   - `.env` (line 18) & `backend/.env` (line 18): `SEED_DEMO_USER=true`.
   - `.env.example` (line 19) & `backend/.env.example` (line 24): `SEED_DEMO_USER=false`.
6. **Supabase Migrations & Docs (`supabase/migrations/*`, `README.md`, `KAIRON_PROJECT_REPORT.md`)**:
   - `supabase/migrations/001_user_data.sql:4`: Sets `workspace_name text not null default 'Northstar Labs'` (sample workspace name default); no demo user SQL seed row in migrations, **however** `002_enterprise_schema.sql:152–156, 166–167` has **world-readable/writable RLS (`using (true)`) on `public.reviews` and `public.audit_log`**!
   - `README.md` / `PRODUCTION_TESTING_REPORT.md`: Documents sample endpoints and outdated `"demo-token"`/test claims; no demo login credentials documented in `README.md`, though `KAIRON_PROJECT_REPORT.md` describes pre-populated overview telemetry.

---

## 4. UI, Visual Hierarchy, Typography, Theme & Accessibility Problems

1. **Broken Light/Dark Theme & CSS Architecture Collapse (`frontend/src/index.css`)**:
   - File has bloated to **9,850 lines (257 KB)** with **944 `!important` declarations** overriding earlier cascade layers.
   - Line `3`: `:root, [data-theme="light"], [data-theme="dark"]` binds **identical dark forest-green CSS variables** to both `[data-theme="light"]` and `[data-theme="dark"]`. Clicking `"Studio Daylight"` in Settings toggles React state `theme`, yet the entire UI stays hardcoded dark/sand via `!important` Page 2 overrides (`lines 7708–8598`).
   - `tailwind.config.js` is configured and `tailwindcss` is installed, yet Tailwind layers (`@tailwind base/components/utilities`) are not used at all.
2. **Visual Noise & Inconsistent Tokens ("Vibe-Coded" Look)**:
   - Mixes competing visual directions within single views: dark obsidian outer shell + warm Sand Beige `.page-content` cockpit + stark `#ffffff` cards + purple gradient pills (`linear-gradient(135deg, #9333ea, #7e22ce)`) + legacy emerald/teal/coral/gold hex colors (`#c084fc`, `#238b67`, `#d76d3c`, `#c75252`) hardcoded inline in TSX (`App.tsx:106, 1680, 1940-1966, 2183, 2189`).
   - Heavy drop-shadows (`0 32px 80px ...`), inset specular highlights, and decorative glowing dots (`.radar-ping-dot`, `.ai-floating-pulse`) distract from data density.
3. **Typography & Number Formatting**:
   - Uses `Fraunces` (editorial display serif) + `DM Sans` instead of neutral analytical UI typography (`Inter` / `Geist`), with `IBM Plex Mono` only applied selectively — data table cells (`customers`, `reviews`) lack uniform `tabular-nums` alignment and currency precision varies (`$1,840,000` vs `$450` vs `$420.00`).
4. **Risk Badges Rely on Color Alone**:
   - `.risk-badge` (`Low`, `Moderate`, `High`, `Critical`) displays only tinted background + text without semantic shape/icon cues, and light-vs-dark contrast ratios are untested against WCAG AA.
5. **Responsiveness & Accessibility Failures**:
   - **`frontend/index.html:6`**: `maximum-scale=1.0, user-scalable=no` blocks pinch-zoom (WCAG 1.4.4 failure).
   - **No reusable UI primitives**: `App.tsx` is a single **4,627-line monolith** mixing inline `style={{...}}` on divs/buttons/selects with inconsistent custom classes, clickable `<div>` elements without `role="button"` or keyboard handlers (`help-card` `App.tsx:1615`, theme cards `App.tsx:3885, 3905`), missing `aria-label` on icon-only buttons (`Pencil`, `MoreHorizontal`, toggle switches `button.toggle`), no accessible data-table fallback for SVG charts, and no focus-visible outlines (`outline: none` at `index.css:76`).
6. **Missing Loading / Error / Empty States & Layout Shift**:
   - `Overview` never shows an empty state or loading skeleton — it silently renders invented dollar figures (`$1,840,000`) and fake priority accounts when `workspaceAccounts` is empty.
   - `Customers` uses `.slice(0, 50)` truncation with zero pagination/virtualization, zero loading skeleton, and zero row-level validation/error display.
   - `WhatIf` swallows simulation errors silently (`.catch(() => undefined)`).
   - `Profile` edit pencil (`App.tsx:3727`) is a dead button with no `onClick` handler.

---

## 5. State Management, Data Sync & ML Integrity Problems

### State & Sync Bugs on Page 2
1. **LocalStorage vs. SQLite Split-Brain (Root Cause of Desync)**:
   - `KaironAppInner` loads `workspaceAccounts` **only from `localStorage`** at initial mount (`App.tsx:4140`) and **never fetches `GET /api/accounts`** or `GET /api/workspace` from the FastAPI backend on login.
   - When `Customers` uploads a CSV (`POST /api/predict/batch`) or loads the sample cohort (`POST /api/cohort/load-enterprise-sample`), the backend saves rows into SQLite `accounts`, **NOT `localStorage`**. Meanwhile `onRefreshWorkspace` calls `loadWorkspaceAccounts()` which re-reads stale `localStorage`. Result: `Overview` KPIs, `Overview` Priority Queue, `Overview` Donut, and `WhatIf` account dropdown do **not** reflect uploaded batch accounts!
2. **Disagreeing Calculations Between Views (Reconciliation Failure)**:
   - **Overview vs. ModelDiagnostics Revenue at Risk**: `Overview` sums `a.revenue_at_risk || a.monthly_charges * 6` over `workspaceAccounts` (`App.tsx:1775`), while `ModelDiagnostics` prioritizes `batch.total_revenue_at_risk` (`App.tsx:2841`) OR `workspaceAccounts`, and `Customers` reads `batch` OR `workspaceAccounts` with completely separate tier filter states (`tierFilter` vs `wsTierFilter`). Meanwhile `backend/app/predictor.py` computes `revenue_at_risk = monthly_charges * 12 * (prob / 100)`, while fallback `App.tsx:2027` computes `mrr * 6 * (churnProb / 100)`!
   - **Overview Top KPI vs. Overview Charts**: On an empty workspace (`workspaceAccounts = []`), the KPI cards show `$1,840,000` Protected ARR / `24 accounts` / `91.4%`, the Focus Queue shows `4` fake companies (`3 Priority Accounts`), the Donut chart shows **`0 accounts` (`0%`)**, and the line/bar charts plot static hardcoded SVG geometry unrelated to any account data.
3. **Duplicated / Siloed Fetches & Missing Global Filters**:
   - No global filter bar (date range, segment, plan, risk level) and zero URL query-param synchronization (`useSearchParams` / `window.location.search`).
   - `Scorer` triggers an un-cancelled `setTimeout(score, 450)` on every keystroke/slider move when `company_name` is non-empty (`App.tsx:4431-4436`), firing `POST /api/predict` + saving duplicate `acc-${Date.now()}` snapshots on every single slider drag without `AbortController`!
   - `Topbar` search callback is a no-op (`onSearch={() => undefined}`, `App.tsx:4494`), and `Overview` timeframe dropdown (`12m`, `6m`, `30d`) only swaps 3 hardcoded SVG paths without filtering KPIs, donut, or tables.
   - `ModelDiagnostics` displays hardcoded UI copy claiming `"7,043 enterprise SaaS holdout set"` (`App.tsx:2970`), whereas `metadata.json` was actually trained on `3,500` synthetic rows (`700` test samples = 20% holdout).

### ML Pipeline Integrity Issues (`backend/app/`)
1. **NPS Bug in Synthetic Data Generator (`data_generator.py:85`)**: `1.0 if has_tech_support.any() else 0.0` uses scalar `.any()` so **all** 3,500 rows receive `+1.0` NPS boost regardless of whether `has_tech_support` is `True` or `False`.
2. **Deterministic Target Separation (`data_generator.py:110`)**: `churned = (probabilities > 0.50).astype(int)` cuts along a deterministic hyperplane rather than Bernoulli sampling, producing an inflated `ROC-AUC = 0.984` and letting Logistic Regression fit the linear decision boundary cleanly without realistic variance.
3. **Fake Feature Explanations (`predictor.py:37-194`)**: `calculate_local_impacts` returns hardcoded heuristics (`+24.5`, `+30.0`, etc.) instead of true model contributions (`coef * x_transformed` / SHAP values), and `model_trainer.py:169` multiplies unnormalized Logistic Regression `abs(coef_)` by `100` (`377.5%`).
4. **Silent Fallback Masking (`api.ts:60-88`)**: `predictCustomer` and `simulateWhatIf` silently swallow non-OK HTTP responses (even `401 Unauthorized` or `500`) and compute client-side heuristic numbers from `fallbackModel.ts` without notifying the user or surfacing error state!
5. **Silent CSV Column Imputation (`predictor.py:384-452`)**: Missing/malformed CSV values silently fill constants (`500.0`, `12`, `65.0`, `8`) with zero row-level validation errors or data quality reporting.

---

## 6. Console Errors, Type Safety & Build Output

- **Live Runtime Browser Check (`chrome://inspect` / Chrome DevTools)**: Attempted via the `browser` subagent, which failed to connect (`DevToolsActivePort` missing / remote debugging not enabled on Chrome). Therefore **live Chrome DevTools console logs were not directly observed in Phase 0** and will be verified via Playwright in Phase 3.
- **Static Code & Code-Triggered Console Observations**:
  1. **Expected Unauthenticated Console Error on Page 1 Boot**: `KaironAppInner` calls `fetchCurrentAuthUser()` -> `GET /api/auth/me` unconditionally on initial mount (`App.tsx:4150`), which returns HTTP `401 Unauthorized` whenever the user is logged out (browsers log `Failed to load resource: 401 (Unauthorized)` in DevTools Console on initial landing page load).
  2. **TypeScript Strictness & Compiler Checks (`npx tsc --noEmit --noUnusedLocals --noUnusedParameters`)**: Exited with **code 1** reporting **57 unused symbols/imports** across `App.tsx`, `AIAssistantDrawer.tsx`, `CommandPalette.tsx`, `PlatformTourModal.tsx`, `Toast.tsx`, `auth.ts`, `userData.ts`, and `crypto.ts`.
  3. **Unsafe `any` Types**: Found **24 occurrences** of `: any` / `as any` in `frontend/src/` (`App.tsx`, `api.ts`, `auth.ts`, `userData.ts`) because `noUnusedLocals` / `noUnusedParameters` are disabled in `frontend/tsconfig.json`.
  4. **Production Build (`npm --prefix frontend run build`)**: Currently passes `tsc && vite build`, emitting `200.71 kB` CSS (`index-C9q4rkPx.css`) and `414.34 kB` main bundle (`index-aGtqLVLi.js`).

---

## 7. Dead Code & Unused Artifacts

1. **`frontend/src/utils/crypto.ts`**: Entire module (`133 lines`) is never imported anywhere; [e2ee.ts](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/frontend/src/services/e2ee.ts) is the active E2EE implementation.
2. **`backend/app/static_build/assets/`**: Contains **56 old hashed JS/CSS bundle files** left behind because deploy/copy scripts overwrite without pruning old hashed chunks.
3. **`frontend/src/App.tsx` Dead Symbols / Inert Controls**:
   - `KaironMark`, `fetchSecurityAudit`, `getAuthSession`, `getDemoUser`, `signInDemo`, `signInWithGoogle`, `signInWithPassword`, `signUpWithPassword`, `subscribeToAuthState`, `registerUser`, `authenticateUser`, `clearWorkspaceAccounts`, `getStoredWorkspaceName`, `getAuthScreenTimeMessage` (all unused imports).
   - `isTransitioning`, `locInfo`, `periodLabel`, `authTagline`, `setViewMode` (`viewMode` stuck at `'workspace'`), `reduceMotion` / `setReduceMotion`, `Topbar.onSearch`, `Profile` edit button (`<Pencil />` with no handler).
   - `MoreHorizontal` button on Overview Donut card (`App.tsx:2206`) with no `onClick`.
4. **`frontend/src/components/` Unused Imports**: Unused Lucide/service imports across `AIAssistantDrawer.tsx`, `CommandPalette.tsx`, `PlatformTourModal.tsx`, `Toast.tsx`.
5. **`frontend/src/services/userData.ts` Unused/Legacy Code**: Unused `fetchNotesFromDb` import, unused `userName` parameter, and legacy `isDemoSession()` branches.
6. **`frontend/src/index.css` CSS Bloat**: Thousands of superseded Page 1/Page 2 declarations overridden by trailing `!important` blocks (`lines 7708–9850`).
7. **Legacy Root Artifacts**: `Screenshot 2026-11-15 132457.png` (unreferenced screenshot at repo root).

---

## 8. Prioritized Action Plan (Phases 1–5)

1. **Phase 1 — Design System & Reusable Component Library**
   - Install **TanStack Query (`@tanstack/react-query`)** + Playwright/Vitest tooling (if approved), wire Tailwind CSS layers properly, and replace the 9,850-line CSS monolith with clean CSS variables for **both Light and Dark WCAG AA themes** (`Inter` / `Geist` + `JetBrains Mono` / `IBM Plex Mono` with `tabular-nums`, 4/8px scale, neutral slate grays + deep ocean teal `#0F766E` / `#14B8A6` accent + colorblind-safe Okabe-Ito-inspired risk scale with icons/labels, zero glassmorphism/purple blobs/emojis).
   - Build reusable typed UI library in `frontend/src/components/ui/`: `Button`, `Input`, `Select`, `Badge`, `Card`, `KpiTile`, `DataTable`, `Tabs`, `Drawer`, `Modal`, `Toast`, `Skeleton`, `EmptyState`, `ErrorState`, `Tooltip`.

2. **Phase 2 — Page 1 Redesign & Total Removal of Demo User**
   - Redesign Page 1 (`Landing / Sign In`) using the Phase 1 design system: clear product value proposition, interactive **real UI product preview** (explicitly labeled `"Sample data"`), 4-step workflow (`Upload data -> Score risk -> Explain -> Act`), accessible responsive markup (remove `user-scalable=no`, add full SEO/OG meta + SVG favicon), zero fake testimonials/logos. *(Out-of-scope OTP/Google auth handlers stay intact and only receive consistent styling/entry integration.)*
   - Remove **every** demo user reference: delete Quick Demo button, `demo@kairon.io`, `kairon2026`, `SEED_DEMO_USER`, `getRegisteredUsers()` auto-seeding, `ensure_demo_account_seeded()`, `DemoUser`/`signInDemo` helpers, and remove `demo@kairon.io` row from `backend/kairon.db` + document Supabase manual cleanup steps.
   - Build a clean first-time empty state on Page 2 for new users (CSV upload CTA, downloadable template, schema requirements note) instead of invented numbers.

3. **Phase 3 — Page 2 Redesign, Modularization & Single-Source-of-Truth State Sync**
   - Split monolithic `App.tsx` into modular domain pages/components + TanStack Query hooks (`useAccounts`, `useModelMetrics`, `useReviews`, `useWorkspace`).
   - Add persistent global filter bar (`dateRange`, `segment/contract`, `riskTier`, `search`) synced with URL search params so every widget (KPIs with sparklines & deltas, risk distribution chart, churn-risk trend, cohort retention heatmap, sortable/paginated account table, and Account Detail Drawer) cross-links and reconciles mathematically to the exact same filtered set.
   - Replace silent fallbacks (`fallbackModel.ts`) with real error/retry banners, add debounced/cancellable requests (`AbortController`), upgrade batch upload with row-level validation & progress + CSV export, and upgrade Team Reviews with workflow states (`Suggested`, `In progress`, `Done`), owner, and outcome tracking.
   - Add Playwright E2E + automated reconciliation tests verifying empty state -> upload -> score -> table -> drawer -> export, URL filter sync, 375px / 768px / 1440px responsiveness, keyboard navigation/ARIA, and **zero console errors**.

4. **Phase 4 — High-Impact Enhancements & ML Integrity Fixes (Proposal -> Approval -> Build)**
   - Propose ranked improvements (business-aware cost-benefit threshold slider, calibrated probabilities + uncertainty intervals, inline What-If simulator inside Account Drawer, upload data-quality & drift monitoring, full Model & Methodology card backed by `/results` with ROC-AUC/PR-AUC/Brier/calibration/SHAP, audit log & exports) and fix backend ML flaws (`data_generator.py` `.any()` bug & Bernoulli sampling, true linear/tree SHAP-style contributions instead of hardcoded weights, normalized feature importances, baseline comparisons).

5. **Phase 5 — Engineering Polish, Archiving Dead Code & Documentation**
   - Move dead code (`frontend/src/utils/crypto.ts`, legacy `Screenshot 2026-11-15 132457.png`, stale assets) to `/archive` and list them.
   - Enable `noUnusedLocals` & `noUnusedParameters`, eliminate all `any` types, verify backend pytest + frontend build + Playwright E2E, capture before/after screenshots of Page 1 and Page 2, and update `README.md`, `.env.example`, `Dockerfile`s, and architecture diagram.
