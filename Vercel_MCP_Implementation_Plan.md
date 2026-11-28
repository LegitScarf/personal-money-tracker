# Step-by-Step Implementation Plan: Vercel MCP Connection & Full Production Rollout

This plan combines **Vercel's official MCP documentation** (`https://vercel.com/docs/agent-resources/vercel-mcp` and `/tools`) with **Antigravity's MCP system** to execute the complete production rollout of **Salary Ledger (`LegitScarf/personal-money-tracker`)** in our agreed security-first order:

1. **Connect & Authorize Vercel MCP** (`https://mcp.vercel.com`)
2. **Step 1 — Authentication / Access Lock** (so the app is locked before its first public deploy)
3. **Step 2 — Neon Cloud PostgreSQL + Vercel Serverless Wiring**
4. **Step 3 — Mobile PWA Home-Screen Install**
5. **Provision, Inject Secrets & Deploy to Production via Vercel MCP**

---

## Phase 0: Connect Antigravity to Vercel MCP (Your One-Time Setup)

Per Vercel's documentation, Vercel MCP is a remote **Streamable HTTP** MCP server (`https://mcp.vercel.com`) secured via **OAuth 2.0** with explicit per-client user consent and team-scoped permissions.

### Option A — 1-Click via Antigravity Agent Marketplace (Recommended)
1. Click **Add** on the official **Vercel** plugin card shown in chat (`antigravity-plugins-partners/plugin/vercel-plugin`), which bundles the official `https://mcp.vercel.com` server.
2. When prompted, complete the **Vercel OAuth sign-in flow** in your browser.
3. **Important (Team & Git Grant):** On the Vercel authorization screen, explicitly grant access to the **Personal Account / Team** where you want `personal-money-tracker` deployed, and ensure Vercel's GitHub integration has access to `LegitScarf/personal-money-tracker`.

### Option B — Manual Global Configuration (`mcp_config.json`)
Because Antigravity natively supports the MCP **Streamable HTTP** transport (`url`), you can alternatively register Vercel MCP in `C:\Users\KIIT\.gemini\config\mcp_config.json` (or via **Additional Options (`...`) → MCP Servers** in the Antigravity UI):

```json
{
  "mcpServers": {
    "vercel": {
      "url": "https://mcp.vercel.com"
    }
  }
}
```
After saving, open **Additional Options (`...`) → MCP Servers**, start/authenticate `vercel`, and approve the browser OAuth prompt.

### Inputs to Share Once Connected
Once Vercel MCP is connected, send me one message with:
1. Your **Neon Pooled Connection String** (`postgresql://...`).
2. Your chosen **Access Passcode / PIN** for unlocking the app (or ask me to generate a strong passphrase for you).

---

## Phase 1: Authentication / Access Lock (Executed First)

We build and test the lock **before** linking or deploying to Vercel so financial endpoints are never publicly exposed without authentication.

### Step 1.1 — Backend Session & Passcode Guard (`backend/app/security.py` & `routers/auth.py`)
1. Add two config settings in `backend/app/config.py`:
   - `TRACKER_ACCESS_PASSCODE` (when set, enables mandatory lock across all data APIs).
   - `TRACKER_SESSION_SECRET` (64-char hex secret used to HMAC-sign session cookies; falls back to a deterministic SHA-256 derivation only if omitted, though we will generate and inject a dedicated 256-bit random secret on Vercel).
2. Create `backend/app/security.py`:
   - Constant-time passcode comparison via `secrets.compare_digest` to prevent timing side-channels.
   - Stateless 30-day HMAC-SHA256 token (`{expires_unix}.{signature}`) stored in an `HttpOnly`, `SameSite=Lax`, `Secure` (auto-enabled on HTTPS / Vercel) cookie named `tracker_session`.
   - `require_auth` FastAPI dependency returning `401 Unauthorized` whenever a request lacks a valid, unexpired `tracker_session` cookie.
3. Create `backend/app/routers/auth.py`:
   - `GET /api/auth/status` → `{"lock_enabled": bool, "authenticated": bool}`
   - `POST /api/auth/unlock` → verifies passcode (with failed-attempt throttling delay) and sets the 30-day `HttpOnly` cookie.
   - `POST /api/auth/lock` → clears the cookie immediately.
4. Wire `dependencies=[Depends(require_auth)]` onto `dashboard`, `transactions`, `cycles`, and `settings` routers in `backend/app/main.py` (leaving `/api/health` and `/api/auth/*` public).

### Step 1.2 — Frontend Hallmark `Dusk` Lock Screen (`frontend/`)
1. Update `frontend/src/lib/apiClient.ts` to include `credentials: 'same-origin'` and emit a global `tracker:unauthorized` event on `401` responses.
2. Create `frontend/src/components/LockScreen.tsx` adhering strictly to Hallmark `Dusk` Floor rules (centered smoked-glass panel on slate `--color-paper`, password input, primary periwinkle `Unlock ledger` pill, all interactive states, zero financial DOM nodes mounted while locked).
3. Add a `Lock` button in `TopBar.tsx` when `lock_enabled` is true so you can lock your session anytime.
4. Add `backend/tests/test_auth.py` testing unauthenticated `401` rejection, wrong passcode rejection, valid cookie unlock, and lock/logout.

---

## Phase 2: Cloud PostgreSQL (Neon) + Vercel Serverless Wiring

### Step 2.1 — SQLAlchemy + Neon Driver Setup
1. Add `psycopg[binary]>=3.2.0` to `backend/requirements.txt` and create a root `requirements.txt` (`-r backend/requirements.txt`) so Vercel's Python builder installs all FastAPI + Postgres dependencies automatically.
2. Update `backend/app/config.py` to normalize `postgres://` and `postgresql://` connection strings to `postgresql+psycopg://` (while keeping local `sqlite:///...` fallback when `TRACKER_DATABASE_URL` is unset).
3. Update `backend/app/database.py` to pass `pool_pre_ping=True` (and `pool_recycle=300` on Postgres) so SQLAlchemy cleanly reconnects when Neon wakes from serverless auto-suspend.

### Step 2.2 — Vercel Unified ASGI + Static Build Config
1. Create `api/index.py` exposing `app` from `backend/app/main.py` for Vercel's Python serverless runtime.
2. Create `vercel.json` at the repo root:
   - `buildCommand`: `cd frontend && npm ci && npm run build`
   - `outputDirectory`: `frontend/dist`
   - `headers`: `Cache-Control: no-cache` on `/sw.js` and `/manifest.webmanifest`
   - `rewrites`:
     - `/api/(.*)` → `/api/index.py`
     - `/((?!api/|icons/|manifest\.webmanifest|sw\.js|apple-touch-icon\.png).*)` → `/index.html`
3. Verify schema creation and read/write round-trip against your Neon database.

---

## Phase 3: Mobile PWA Home-Screen Install

### Step 3.1 — App Icons & Manifest
1. Generate crisp `Dusk`-palette PNG icons (`192×192`, `512×512`, `512×512` maskable, and `180×180` `apple-touch-icon.png`) into `frontend/public/icons/` and `frontend/public/apple-touch-icon.png`.
2. Create `frontend/public/manifest.webmanifest` (`name: "Salary Ledger"`, `short_name: "Ledger"`, `display: "standalone"`, `start_url: "/?tab=overview"`, `background_color: "#10131c"`, `theme_color: "#10131c"`).
3. Add `<link rel="manifest">`, `<link rel="apple-touch-icon">`, `theme-color`, and iOS standalone `<meta>` tags to `frontend/index.html`.

### Step 3.2 — Safe Network-First Service Worker
1. Create `frontend/public/sw.js`:
   - **Bypass `/api/*` completely** so authenticated financial balances, rolling allowances, and lock status are never served from browser cache.
   - Cache static shell assets (`index.html`, JS/CSS bundles, icons, manifest) with automatic version cleanup on activate.
2. Register `/sw.js` in `frontend/src/main.tsx` in production builds (`import.meta.env.PROD`).
3. Run full local verification (`npm run build`, `pytest` including Hallmark Floor audit & auth tests), then commit and `git push origin main` to `LegitScarf/personal-money-tracker`.

---

## Phase 4: Automated Provisioning & Deployment via Vercel MCP Tools

Once the updated `main` branch is pushed to GitHub, I will use the audited tools from `https://vercel.com/docs/agent-resources/vercel-mcp/tools` in this exact sequence:

| Step | Vercel MCP Tool | Action We Perform |
| :--- | :--- | :--- |
| **4.1** | `list_teams` & `list_projects` | Verify OAuth access, identify your target `teamId` / `slug`, and check whether `personal-money-tracker` already exists. |
| **4.2** | `create_git_project` | Link `LegitScarf/personal-money-tracker` (`provider: "github"`, `projectName: "personal-money-tracker"`, `deploy: false` initially so secrets exist *before* first boot). |
| **4.3** | `create_project_env` (`upsert: "true"`) | Inject encrypted environment variables for `["production", "preview"]`:<br>• `TRACKER_DATABASE_URL` *(your Neon URL)*<br>• `TRACKER_ACCESS_PASSCODE` *(your lock passcode)*<br>• `TRACKER_SESSION_SECRET` *(fresh 64-hex cryptographic secret)* |
| **4.4** | `filter_project_envs` | Confirm all 3 environment variables are present on the project without exposing raw secrets in logs. |
| **4.5** | `create_deployment` | Trigger a production deployment (`target: "production"`, `skipAutoDetectionConfirmation: "1"`) from `LegitScarf/personal-money-tracker` (`main`). |
| **4.6** | `get_deployment` | Poll deployment status until `READY` (or diagnose immediately if `ERROR`). |
| **4.7** | `get_runtime_logs` & `get_runtime_errors` | Inspect FastAPI serverless cold-start logs to verify Neon PostgreSQL table initialization succeeded cleanly with zero runtime errors. |
| **4.8** | `web_fetch_vercel_url` | Verify live production endpoints (`/api/health` → `200`, `/api/dashboard` without cookie → `401 Locked`, `/manifest.webmanifest` → `200`, `/` → Hallmark `Dusk` SPA). |

---

## Phase 5: Rollout Risks & Concrete Mitigations

1. **Vercel GitHub App Not Installed on `LegitScarf/personal-money-tracker`:**
   - *Risk:* `create_git_project` fails if your Vercel account hasn't granted the Vercel GitHub App access to the new `personal-money-tracker` repo.
   - *Mitigation:* If `create_git_project` reports missing repo installation access, we can either grant repo access in **Vercel → Settings → Git** or deploy directly using Vercel CLI / `create_deployment` while linking Git.
2. **Vercel Preview Deployment Protection Blocking `manifest.webmanifest`:**
   - *Risk:* Preview URLs on Vercel often sit behind `Vercel Authentication`, which intercepts browser requests to `/manifest.webmanifest` during PWA install checks.
   - *Mitigation:* We target the **Production** domain (`personal-money-tracker-*.vercel.app`, where Vercel Deployment Protection is off by default while **our own `TRACKER_ACCESS_PASSCODE` Lock** protects `/api/*`) and explicitly leave `/manifest.webmanifest` and `/icons/*` unblocked so Android/iOS can install the PWA cleanly.
3. **Neon Serverless Cold-Start Latency (`~400–800ms` after idle):**
   - *Risk:* When Neon scales to zero after inactivity, the first database connection takes ~500ms or drops stale pooled sockets.
   - *Mitigation:* Use Neon's `-pooler` endpoint with `?sslmode=require`, configure SQLAlchemy `pool_pre_ping=True`, and rely on our Hallmark 4-state loading skeletons so wake-up feels instantaneous.
4. **Client Tool Subset Differences in Vercel MCP:**
   - *Risk:* As noted in Vercel's `/tools` documentation, depending on OAuth grant scope, some MCP clients expose a narrower tool subset.
   - *Mitigation:* On first connection, I will inspect the exact exposed Vercel MCP schemas in `<mcp_servers>`; for any write action not exposed by the OAuth grant, we have `npx vercel@latest` CLI as an official Vercel-documented fallback.
