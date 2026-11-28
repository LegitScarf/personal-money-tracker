# Step-by-Step Guide: Cloud Deployment, Access Lock & Mobile PWA

This guide walks you step-by-step through taking **Salary Ledger (Personal Money Tracker)** from a local-only app (`http://127.0.0.1:8000`) to a **secure, cloud-synced, installable mobile app** tailored specifically to the existing FastAPI + React/Vite codebase.

---

## 1. Create a Cloud Database & Deploy to Vercel

### Why a Cloud Database Is Needed First
Right now, the backend writes to a local SQLite file (`backend/tracker.db`). Cloud platforms like **Vercel** run Python backends inside ephemeral serverless functions whose local disk is wiped whenever the function sleeps or redeploys. Connecting a free managed **PostgreSQL** database makes your multi-month ledger permanent and accessible from both your laptop and phone.

### Step 1.1 — Provision a Free PostgreSQL Database (Neon or Supabase)
**Neon** (serverless Postgres) or **Supabase** both offer generous free tiers that require no credit card:

1. Go to [neon.tech](https://neon.tech) (or [supabase.com](https://supabase.com)) and sign in with your GitHub account (`LegitScarf`).
2. Create a new project:
   - **Project Name:** `salary-ledger-db`
   - **Region:** Choose the closest region to Bangalore (e.g., **AWS Asia Pacific — Mumbai `ap-south-1`** or **Singapore `ap-southeast-1`**) for sub-50ms latency.
3. Copy the **Pooled Connection String** from your dashboard. It will look like:
   ```text
   postgresql://neondb_owner:YOUR_PASSWORD@ep-cool-fog-123456-pooler.ap-south-1.aws.neon.tech/neondb?sslmode=require
   ```

### Step 1.2 — Add the PostgreSQL Driver & Normalize `DATABASE_URL`
Because our backend already uses **SQLAlchemy 2.0**, no SQL queries or models need to be rewritten. We only add the Postgres driver (`psycopg`) and normalize the URL scheme.

1. Add `psycopg[binary]` to `backend/requirements.txt`:
   ```text
   fastapi>=0.115.0
   uvicorn[standard]>=0.32.0
   sqlalchemy>=2.0.36
   pydantic>=2.10.0
   tzdata>=2024.2
   python-multipart>=0.0.12
   psycopg[binary]>=3.2.0
   ```
2. In `backend/app/config.py`, normalize `postgres://` or `postgresql://` URLs so SQLAlchemy uses `psycopg` v3 automatically:
   ```python
   raw_db_url = os.getenv("TRACKER_DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH.as_posix()}")
   if raw_db_url.startswith("postgres://"):
       DATABASE_URL = raw_db_url.replace("postgres://", "postgresql+psycopg://", 1)
   elif raw_db_url.startswith("postgresql://"):
       DATABASE_URL = raw_db_url.replace("postgresql://", "postgresql+psycopg://", 1)
   else:
       DATABASE_URL = raw_db_url
   ```
3. In `backend/app/database.py`, add `pool_pre_ping=True` to `create_engine(...)` so serverless Postgres connections recover gracefully after idle sleep:
   ```python
   engine = create_engine(
       DATABASE_URL,
       connect_args=connect_args,
       pool_pre_ping=True,
       future=True,
   )
   ```

### Step 1.3 — Add Vercel Routing (`api/index.py` & `vercel.json`)
To host **both** the React SPA and the FastAPI `/api/*` endpoints in a single Vercel project:

1. Create `api/index.py` at the repository root (Vercel's Python runtime automatically discovers ASGI apps in `api/`):
   ```python
   import sys
   from pathlib import Path

   # Make backend/ importable inside Vercel's serverless runtime
   ROOT = Path(__file__).resolve().parent.parent
   sys.path.insert(0, str(ROOT / "backend"))

   from app.main import app  # noqa: E402, F401
   ```
2. Create `requirements.txt` at the repository root pointing to `backend/requirements.txt`:
   ```text
   -r backend/requirements.txt
   ```
3. Create `vercel.json` at the repository root:
   ```json
   {
     "buildCommand": "cd frontend && npm install && npm run build",
     "outputDirectory": "frontend/dist",
     "rewrites": [
       { "source": "/api/(.*)", "destination": "/api/index.py" },
       { "source": "/((?!api/).*)", "destination": "/index.html" }
     ]
   }
   ```
4. Update CORS in `backend/app/main.py`: since Vercel serves both `/api/*` and the frontend from the **exact same domain**, browser requests are same-origin (no extra CORS domain needed, or read `ALLOWED_ORIGINS` from an environment variable).

### Step 1.4 — Deploy on Vercel & Migrate Existing Local Data
1. Log in to [vercel.com](https://vercel.com) with GitHub and click **Add New → Project**.
2. Import your newly created GitHub repository.
3. Under **Environment Variables**, add:
   - `TRACKER_DATABASE_URL` = *(your Neon/Supabase pooled connection string)*
4. Click **Deploy**. On the first request, FastAPI's startup lifespan (`Base.metadata.create_all`) will automatically create `user_settings`, `budget_cycles`, and `transactions` in PostgreSQL.
5. **1-Click Data Migration (Optional):** If you already logged transactions locally, open `http://127.0.0.1:8000/?tab=settings` → click **Download JSON backup**, then open your live Vercel URL → **Settings** → **Restore from JSON backup**.

---

## 2. Add Authentication / Access Lock

### Choosing the Right Auth Pattern for a Personal Finance App
For a **single-owner personal tracker**, avoid open public registration flows—you want **only yourself** to ever unlock the ledger. The cleanest, zero-third-party-cost architecture is a **Server-Verified Passcode / PIN + Signed `HttpOnly` Cookie** (using Python's built-in `hmac`, `hashlib`, and `secrets` modules—zero external auth vendor lock-in).

### Step 2.1 — Define Security Environment Variables
Add two secrets to your environment (`.env` locally and Vercel Environment Variables in production):
- `TRACKER_ACCESS_PASSCODE`: A strong PIN or passphrase only you know (e.g., `correct-horse-9284`).
- `TRACKER_SESSION_SECRET`: A 64-character random hex string generated via:
  ```powershell
  .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))"
  ```

### Step 2.2 — Create Signed Session Verification (`backend/app/security.py`)
1. **Constant-Time Passcode Check:** Verify the submitted passcode with `secrets.compare_digest(submitted, expected)` to prevent timing attacks.
2. **Signed Stateless Session Token:** Issue a token formatted as `{expires_unix}.{hmac_sha256_signature}` signed with `TRACKER_SESSION_SECRET`, valid for 30 days so you stay signed in on your phone.
3. **Set an `HttpOnly` Cookie:**
   ```python
   response.set_cookie(
       key="tracker_session",
       value=signed_token,
       max_age=30 * 24 * 3600,  # 30 days
       httponly=True,           # Inaccessible to XSS JavaScript
       secure=True,             # HTTPS-only in production (False on localhost)
       samesite="lax",          # Protects against CSRF while allowing normal navigation
       path="/",
   )
   ```
4. **FastAPI Guard Dependency (`require_auth`):**
   - Reads `Cookie(default=None, alias="tracker_session")`.
   - Validates signature and expiry timestamp; raises `HTTPException(status_code=401, detail="Locked")` if missing, tampered, or expired.
   - If `TRACKER_ACCESS_PASSCODE` is unset locally, you can optionally bypass the lock on `127.0.0.1` for frictionless local dev while enforcing it strictly whenever `TRACKER_ACCESS_PASSCODE` is set.

### Step 2.3 — Attach the Lock to All Protected Routers
1. Create `backend/app/routers/auth.py` with three lightweight endpoints:
   - `GET /api/auth/status` → returns `{"authenticated": true | false, "lock_enabled": true | false}`
   - `POST /api/auth/unlock` → verifies passcode (with a 1-second delay on wrong attempts to throttle brute-force guesses) and sets the `tracker_session` cookie
   - `POST /api/auth/lock` → clears the `tracker_session` cookie
2. In `backend/app/main.py`, attach `dependencies=[Depends(require_auth)]` to the four data routers:
   ```python
   protected = [Depends(require_auth)]
   app.include_router(dashboard.router, dependencies=protected)
   app.include_router(transactions.router, dependencies=protected)
   app.include_router(cycles.router, dependencies=protected)
   app.include_router(settings.router, dependencies=protected)
   ```

### Step 2.4 — Build the Hallmark `Dusk` Lock Screen (`frontend/`)
1. In `frontend/src/lib/apiClient.ts`, ensure `credentials: 'same-origin'` is included on `fetch(...)` and dispatch a custom `tracker:unauthorized` event whenever any API call returns `401`.
2. Create `frontend/src/components/LockScreen.tsx` styled in Hallmark `Dusk` (`glass-panel` centered on `--color-paper`, single password input with `autoFocus`, primary periwinkle `Unlock ledger` button).
3. In `App.tsx`, check `/api/auth/status` on boot:
   - While locked, render `<LockScreen />` (zero financial figures exist in the DOM until authenticated).
   - Add a `Lock` button next to the theme toggle in `TopBar.tsx` so you can manually lock the session anytime on a shared computer.

> **Optional Zero-Code Alternative (Cloudflare Zero Trust):** If you attach a custom domain on Cloudflare, you can enable **Cloudflare Access** in front of the domain with an Allowlist policy (`Email == arpanmallik173@gmail.com`), requiring a one-time email PIN or Google sign-in at the CDN edge before any request even reaches Vercel.

---

## 3. Enable PWA Home-Screen Install (Mobile Native Experience)

Turning the React app into a **Progressive Web App (PWA)** lets you tap an icon on your Android/iOS home screen right after making a UPI payment—opening full-screen without browser address bars.

### Step 3.1 — Add App Icons in `frontend/public/icons/`
Create three crisp square PNG icons matching the `Dusk` slate palette (`#10131c` background with periwinkle `₹` / ledger mark):
- `frontend/public/icons/icon-192.png` (`192 × 192`)
- `frontend/public/icons/icon-512.png` (`512 × 512`)
- `frontend/public/icons/icon-maskable-512.png` (`512 × 512` with 20% safe-zone padding for Android adaptive icons)
- `frontend/public/apple-touch-icon.png` (`180 × 180` for iOS home screen)

### Step 3.2 — Create `frontend/public/manifest.webmanifest`
```json
{
  "name": "Salary Ledger — Monthly Money Tracker",
  "short_name": "Ledger",
  "description": "Personal INR 10,000 monthly pool and rolling daily food & travel tracker.",
  "start_url": "/?tab=overview",
  "scope": "/",
  "display": "standalone",
  "orientation": "portrait",
  "background_color": "#10131c",
  "theme_color": "#10131c",
  "icons": [
    {
      "src": "/icons/icon-192.png",
      "sizes": "192x192",
      "type": "image/png"
    },
    {
      "src": "/icons/icon-512.png",
      "sizes": "512x512",
      "type": "image/png"
    },
    {
      "src": "/icons/icon-maskable-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "maskable"
    }
  ]
}
```

### Step 3.3 — Link Manifest & Mobile Meta Tags in `frontend/index.html`
Add these tags inside `<head>` in `frontend/index.html`:
```html
<meta name="theme-color" content="#10131c" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
<meta name="apple-mobile-web-app-title" content="Ledger" />
<link rel="manifest" href="/manifest.webmanifest" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
```

### Step 3.4 — Register a Safe Service Worker (`Network-First` for API)
> **Critical Financial App Rule:** Never cache `/api/*` responses with a cache-first strategy—doing so could show yesterday's remaining allowance! Cache **only static shell assets** (`JS`, `CSS`, fonts, icons) and **always go Network-First (or Network-Only) for `/api/*`**.

1. Create `frontend/public/sw.js`:
   ```javascript
   const CACHE_NAME = 'salary-ledger-shell-v1';
   const SHELL_ASSETS = ['/', '/manifest.webmanifest'];

   self.addEventListener('install', (event) => {
     event.waitUntil(
       caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
     );
     self.skipWaiting();
   });

   self.addEventListener('activate', (event) => {
     event.waitUntil(
       caches.keys().then((keys) =>
         Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
       )
     );
     self.clients.claim();
   });

   self.addEventListener('fetch', (event) => {
     const url = new URL(event.request.url);
     // Never serve cached financial API responses
     if (url.pathname.startsWith('/api/')) {
       return;
     }
     if (event.request.method !== 'GET') {
       return;
     }
     event.respondWith(
       fetch(event.request)
         .then((response) => {
           const copy = response.clone();
           caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
           return response;
         })
         .catch(() => caches.match(event.request).then((cached) => cached || caches.match('/')))
     );
   });
   ```
2. Register the service worker in `frontend/src/main.tsx` (in production HTTPS):
   ```typescript
   if ('serviceWorker' in navigator && import.meta.env.PROD) {
     window.addEventListener('load', () => {
       void navigator.serviceWorker.register('/sw.js');
     });
   }
   ```
3. In `vercel.json` (and `backend/app/main.py` when running locally), ensure `/sw.js` and `/manifest.webmanifest` are served from the static root with `Cache-Control: no-cache` on `sw.js` so updates roll out immediately.

### Step 3.5 — Install on Your Phone
Once deployed over **HTTPS** on Vercel (browsers require HTTPS for PWA installation):
- **On Android (Chrome):**
  1. Open your Vercel URL in Chrome and sign in via your Access Lock.
  2. Tap the **three-dot menu (⋮)** in the top right → tap **Add to Home screen** / **Install app**.
  3. Confirm **Install**. **Ledger** now appears in your app drawer and launches full-screen.
- **On iPhone (Safari):**
  1. Open your Vercel URL in **Safari**.
  2. Tap the **Share** icon at the bottom → scroll down and tap **Add to Home Screen**.
  3. Tap **Add** in the top right, then open **Ledger** from your home screen and sign in once.

---

## Recommended Implementation Order

When you are ready to ship to the cloud, implement in this exact order:
1. **Authentication Lock first** (so the app is already protected the moment its first public deployment goes live).
2. **PostgreSQL (`Neon`/`Supabase`) + `vercel.json`** (so cloud storage + Vercel build work together).
3. **PWA Manifest, Icons & Service Worker** (test install directly from the live HTTPS Vercel URL).
