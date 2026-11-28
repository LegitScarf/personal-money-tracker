# Complete Implementation Plan — Personal Money Tracker

## 1. Overview & Architectural Alignment

This implementation plan translates the product requirements in `Product Idea.txt` into a concrete, build-ready architecture tailored to your workspace setup and frontend design standards:

1. **Python Backend (`.venv`):** Built with **FastAPI + SQLAlchemy 2.0 + Pydantic v2 + SQLite** (upgradeable to PostgreSQL via `DATABASE_URL`), running inside the repository's `.venv` virtual environment.
2. **Hallmark-Driven Frontend (`LegitScarf/hallmark`):** Built with **React + TypeScript + Vite**, strictly governed by Hallmark v2.0.0's **`app screen` scope** (`skills/hallmark/references/flow.md § App screens`), **Floor gates** (`SKILL.md`), and **bespoke inline SVG data visualization rules** (`references/data-viz.md`).
3. **Financial Scope:** Tracks the full **₹10,000 monthly net pool** (credited on the last day of each month) split into the **₹3,000 Food & Travel rolling daily envelope** and the **₹7,000 General Pool**, surfacing exact daily spendable capacity alongside current and historical monthly savings.

---

## 2. Frontend Design Specification (Referenced from `LegitScarf/hallmark`)

Inspecting `LegitScarf/hallmark` reveals specific structural, typographic, and anti-AI-slop rules that directly shape how we build the frontend:

### 2.1 Scope: `app screen` (`flow.md § App screens`)
Because this is a daily working finance tool rather than a marketing landing page, we apply Hallmark's **App Screen** contract:
- **CSS Stamp (Line 1 of `tokens.css` / `app.css`):**
  ```css
  /* Hallmark · shape: app screen · genre: modern-minimal · theme: dusk (or almanac) · scope: app · v2.0.0 */
  ```
- **Navigation Shell:** A clean **top bar** with 4 destinations (`Overview`, `Ledger`, `History`, `Settings`). Per `flow.md`, a sidebar is only earned above ~7 destinations and is avoided here.
- **No Marketing Filler:** No marketing hero banner, no stand-in stock photographs, no greeting above four stat tiles (*"Good morning, Arpan"*), and no decorative load-reveal animations.
- **The Signature Object:** Instead of a KPI card wall, the screen opens directly on the **Rolling Daily Allowance Ledger Strip**—today's live spendable figure (`₹102.59`), an inline 1-row quick-expense bar, and the real-time tomorrow projection.
- **Four Mandatory Region States:** Every async data region (`Overview`, `Ledger`, `History`) implements all 4 states from `interaction-and-states.md`:
  1. `loading` (structural skeleton matching row/bar geometry)
  2. `empty` (clear statement of what belongs + 1 primary action)
  3. `error` (exact failure reason + retry action)
  4. `full` (live data)
- **URL-Driven State:** Active tab, selected month (`?month=2026-11`), pool filter (`?pool=food_travel`), and category filter live in the URL query string. Destructive actions (deleting an entry) support inline confirmation or instant undo.

### 2.2 Hallmark Floor Gates (`SKILL.md` — Non-Waivable)
1. **100% Tokenized Styling (`tokens.css` & `base.css`):** Every color (`oklch(...)`) and font family is declared at `:root` by semantic role (`--color-paper`, `--color-ink`, `--color-muted`, `--color-rule`, `--color-accent`, `--color-focus`). Zero hex literals or inline font families outside `:root`.
2. **Typography & Case Discipline:**
   - **Never** use eyebrows above headings or tracked uppercase labels (`uppercase tracking-widest` on table headers/tags is strictly forbidden by Gate 54/67). All table heads, chips, and labels use sentence case, untracked, one step smaller in `--color-muted`.
   - **Tabular Numerals (`font-variant-numeric: tabular-nums`):** Applied to every `₹` amount, axis label, date, and percentage. Paise decimals (`.59`) sit in `--color-muted` without superscripting.
3. **Motion & Layout Safety:**
   - Never `transition: all`; never animate `width`, `height`, `top`, or `left` (use `transform` and `opacity` only, with `prefers-reduced-motion: reduce` fallback).
   - `overflow-x: clip` on `html` and `body` (never `100vw`).
   - Instant `:focus-visible` outline (`2px solid var(--color-focus)`) on every interactive control; all controls implement 8 interactive states (`default`, `hover`, `focus-visible`, `active`, `disabled`, `loading`, `error`, `success`).
   - Zero emojis used as category icons, zero cards-inside-cards, zero purple-to-blue gradients.

### 2.3 Theme Selection from Hallmark Catalog
Two themes in `skills/hallmark/references/themes/` fit a personal financial ledger best:
- **Option A — `Dusk` (Recommended Default, `dusk.md`):** Built specifically for reconciliation and month-end finance (`Wix Madefor Display` + `Wix Madefor Text`, deep slate `oklch(17.5% 0.014 268)`, bone light wells `oklch(95.5% 0.008 75)`, periwinkle signal for on-pace/settled, apricot signal for open/over-pace). Includes Hallmark's native *"month as a strip of days"* bar motif.
- **Option B — `Almanac` (`almanac.md`):** Light editorial ledger (`Hanken Grotesk` heads, `Newsreader` labels, `IBM Plex Mono` right-aligned figures on pale printed sheet `oklch(93.5% 0.008 245)` over cool slate stock, `1px` hairline + `2px` firm rules, zero shadows, deep chart magenta accent).

*(We can ship `Dusk` as default or implement a clean theme token toggle between `Dusk` and `Almanac` at `:root`.)*

### 2.4 Data Visualization (`references/data-viz.md` — Zero Chart Library Bloat)
Per Hallmark's `data-viz.md`, **no third-party chart library (Recharts/Chart.js) and no pie/donut/gauge charts** will be used. Instead, we write semantic, accessible inline SVG components:
1. **Monthly ₹10,000 Pool Split (`Parts of a whole`):** A **stacked horizontal bar** showing `Food & Travel Spent`, `General Spent`, and `Remaining / Saved` out of `₹10,000`.
2. **30-Day Rolling Pace Chart (`Series over time`):** Inline SVG bar strip (`<= 24px` bar width, `2–4px` gaps, zero baseline, `3–5` solid `1px --color-rule` gridlines, single y-axis) plotting daily `Food & Travel` spend against the rolling allowance reference line, with future days hatched.
3. **Multi-Month Spent vs. Saved (`History`):** Horizontal/grouped zero-baseline bars paired with a ruled monthly comparison ledger table.

---

## 3. System Architecture & Directory Structure

```text
Tracker/
├── .venv/                          # Python 3.14 virtual environment (created)
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py                 # FastAPI app, CORS, static SPA mount
│   │   ├── config.py               # Settings (DATABASE_URL, IST timezone, defaults)
│   │   ├── database.py             # SQLAlchemy 2.0 engine & session management
│   │   ├── models.py               # ORM models: UserSettings, BudgetCycle, Transaction
│   │   ├── schemas.py              # Pydantic v2 request/response contracts
│   │   ├── services/
│   │   │   ├── allowance.py        # Pure Rolling Daily Allowance math engine (paise)
│   │   │   └── cycles.py           # Cycle creation, rollover, month summaries, export
│   │   └── routers/
│   │       ├── dashboard.py        # GET /api/dashboard (current cycle + daily strip)
│   │       ├── transactions.py     # CRUD + undo/restore + filtering
│   │       ├── cycles.py           # GET /api/cycles (history), POST rollover/close
│   │       └── settings.py         # GET/PATCH settings, CSV/JSON export & backup
│   ├── tests/
│   │   ├── test_allowance_math.py  # Exhaustive unit tests for rolling math & edge cases
│   │   └── test_api.py             # FastAPI TestClient integration tests
│   └── requirements.txt
├── frontend/
│   ├── index.html                  # Google Fonts (Wix Madefor / IBM Plex Mono)
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts              # Proxies /api -> http://127.0.0.1:8000
│   └── src/
│       ├── styles/
│       │   ├── tokens.css          # Hallmark stamp + :root OKLCH & typography tokens
│       │   ├── base.css            # Hallmark Floor rules (reset, focus, clip, motion)
│       │   └── app.css             # App-screen layout, ruled tables, controls, states
│       ├── types/
│       │   └── api.ts              # Strict TypeScript mirror of Pydantic schemas
│       ├── lib/
│       │   ├── format.ts           # en-IN currency formatting (paise -> ₹) & IST dates
│       │   └── apiClient.ts        # Typed fetch wrapper with error handling
│       ├── components/
│       │   ├── TopBar.tsx          # 4-tab app chrome + cycle selector
│       │   ├── QuickLogBar.tsx     # Inline 1-row fast entry + Bangalore presets + live preview
│       │   ├── DailyStripChart.tsx # Bespoke inline SVG 30-day bar & allowance line
│       │   ├── PoolSplitBar.tsx    # Bespoke inline SVG ₹10k stacked horizontal bar
│       │   ├── HistoryChart.tsx    # Bespoke inline SVG multi-month Spent vs. Saved chart
│       │   └── LedgerTable.tsx     # Ruled transaction table with inline edit & undo delete
│       └── views/
│           ├── OverviewView.tsx    # Today's allowance hero figure + QuickLog + charts + recent 8
│           ├── LedgerView.tsx      # Full filterable/searchable monthly transaction table
│           ├── HistoryView.tsx     # Month-over-month comparison + past cycle drill-down
│           └── SettingsView.tsx    # ₹10k / ₹3k config, 30-day vs calendar toggle, JSON/CSV export
├── Product Idea.txt
├── Product_Analysis_and_Roadmap.md
└── Implementation_Plan.md
```

---

## 4. Core Rolling Budget Engine & Data Contracts

### 4.1 Integer Paise Storage & Exact Rolling Formula
All currency values are stored as **integers in paise** (`₹3,000.00` = `300_000` paise; `₹10,000.00` = `1_000_000` paise).

For any day $d \in \{1, \dots, N\}$ in a cycle with Food & Travel budget $B$ (in paise):
1. **Cumulative Prior Spend:** $S_{\text{before } d} = \sum_{t < d} \text{amount\_paise}(t)$ for `pool == 'food_travel'`.
2. **Remaining Days (inclusive of $d$):** $R_d = \max(1, N - d + 1)$.
3. **Today's Starting Allowance:**
   $$\text{Allowance}_d = \max\left(0, \left\lfloor \frac{B - S_{\text{before } d}}{R_d} + 0.5 \right\rfloor\right)$$
4. **Remaining Today:** $\text{Remaining}_d = \text{Allowance}_d - S_{\text{today } d}$.
5. **Tomorrow's Projected Allowance (Live Preview):**
   $$\text{Projected}_{d+1} = \max\left(0, \text{round}\left(\frac{B - (S_{\text{before } d} + S_{\text{today } d} + \Delta_{\text{draft}})}{\max(1, N - d)}\right)\right)$$
   *(As you type `₹25` into the Quick-Log input on Day 1 of a 30-day cycle, the UI immediately previews: `Tomorrow's allowance: ₹102.59 (+₹2.59/day)`.)*
6. **Monthly Net Savings:**
   $$\text{Net Saved} = \text{Net Pool (₹10,000)} - \left(S_{\text{food\_travel}} + S_{\text{general}}\right)$$

---

## 5. Downside Risks & Concrete Mitigations

Implementing a dynamic rolling daily budget and custom full-stack tracker introduces **nine real product, mathematical, behavioral, and technical downside risks**. Below is how each risk manifests and how our implementation mitigates it by design:

### Risk 1: Late-Month "Cliff Effect" & End-of-Month "Windfall Binge" (Math/Behavioral Risk)
- **The Downside:** Because the denominator $N - d + 1$ shrinks toward `1` at month-end, spending volatility explodes in the final week. Overspending by ₹200 on Day 2 drops Day 3's allowance by just `₹6.90`, whereas overspending by ₹200 on Day 28 slashes Days 29–30 by `₹100/day` (potentially hitting ₹0). Conversely, disciplined underspending for 25 days can inflate Day 28–30's daily allowance to `₹350+/day`, psychologically encouraging wasteful end-of-month splurging instead of saving.
- **Mitigation:**
  1. **Live Tomorrow-Impact Preview:** Before saving any expense, the Quick-Log bar displays the exact rupee delta on tomorrow's allowance so late-month sensitivity is never a surprise.
  2. **Optional Daily Allowance Cap ("Savings Lock"):** A setting (`cap_daily_allowance_paise`, e.g., `₹150/day` or `off` by default) lets you cap displayed daily spendable allowance while routing surplus above the cap into **"Protected Food & Travel Savings"**—preventing accidental month-end lifestyle creep while still keeping your true unspent balance visible.

### Risk 2: Salary Credit Date Drift & Month-Boundary Ambiguity (Financial Timing Risk)
- **The Downside:** Receiving salary on the *"last day of every month"* creates boundary edge cases: months have 28, 29, 30, or 31 days, and companies in India pay early when the last day falls on a weekend or bank holiday (e.g., credited on Nov 28/29 instead of Nov 30). Spending from the newly credited salary on the evening of the 30th can accidentally be logged into the *closing* month, distorting both months' savings.
- **Mitigation:**
  1. **Explicit `cycle_id` Ownership:** Transactions belong to a `BudgetCycle` record rather than relying solely on naive month-string slicing. On the last 3 days of any cycle, the Quick-Log bar surfaces a 1-click toggle (*"Charge to current month vs. next month's cycle"*) and a *"Close Month & Start New Cycle"* action.
  2. **Per-Cycle Locked Denominator ($N$):** Users can choose **Actual Calendar Days (`28–31`)** or **Fixed 30-Day Mode** in Settings. Once a cycle is created, its `total_days` and budget figures are snapshotted on `budget_cycles`, ensuring future setting changes never rewrite past months' history.

### Risk 3: Pool Spillover Blindness & Category Gaming (Accounting Integrity Risk)
- **The Downside:** If `Food & Travel` spend exceeds ₹3,000, clamping the daily allowance at `₹0` hides further overruns unless coupled to the rest of the ₹10,000 budget. Alternatively, a user might log a ₹400 dinner under the `General (₹7,000)` pool just to avoid breaking their daily ₹100 streak—creating an illusion of Food & Travel discipline while silently draining monthly savings.
- **Mitigation:**
  1. **Automatic Overrun Spillover Accounting:** Any `Food & Travel` spend above `₹3,000` is explicitly shown as `Pool Overrun (-₹X)` and deducted from the `₹7,000` General Pool's remaining capacity so `Total Available` never exceeds the true remaining balance out of `₹10,000`.
  2. **Cross-Pool Category Visibility:** Ledger and History summaries show both Pool totals (`Food & Travel` vs. `General`) *and* category breakdowns (so `Dining/Outings` logged in `General` remain transparent during monthly review).

### Risk 4: Floating-Point Drift & Stored-State Desynchronization (Data Integrity Risk)
- **The Downside:** Storing daily allowances as floats (`102.5862...`) or mutating cached `remaining_allowance` columns whenever transactions are added, edited, backdated, or deleted inevitably causes penny-rounding drift and stale balances.
- **Mitigation:**
  1. **Integer Paise Everywhere:** SQLite columns use strict `INTEGER` paise; Python uses integer math; TypeScript formats paise to `₹` only at render time.
  2. **Event-Sourced / Purely Derived Balances:** Daily allowances and monthly savings are **never stored as mutable counters**—they are computed deterministically on read from `budget_cycles` + `transactions`. Editing or backdating an entry from 5 days ago automatically and accurately recalculates every subsequent day's curve.

### Risk 5: Micro-Transaction Logging Fatigue in Daily Bangalore Commutes (Adoption Risk)
- **The Downside:** Logging 4–6 small daily UPI spends (₹15 chai, ₹35 metro, ₹65 darshini breakfast, ₹80 auto) quickly becomes a chore if each entry requires opening a modal, picking dates, and filling multiple inputs. Missing two days causes users to abandon manual trackers altogether.
- **Mitigation:**
  1. **Zero-Modal 1-Row Inline Entry + Keyboard/Touch Speed:** The Quick-Log bar sits directly at the top of `Overview` and `Ledger`: enter amount → tap category pill → press Enter (under 3 seconds).
  2. **1-Tap Quick Chips & Yesterday Backfill:** Configurable 1-tap preset chips (`Chai ₹20`, `Metro ₹40`, `Meal ₹80`, `Auto ₹100`) plus a 1-tap `Today | Yesterday | Pick Date` toggle make catching up on missed entries effortless.

### Risk 6: Timezone Boundary Corruption (`UTC` vs. `Asia/Kolkata` IST) (Technical Bug Risk)
- **The Downside:** JavaScript's `new Date().toISOString().slice(0, 10)` uses UTC. In Bangalore (`UTC+05:30`), an expense logged between `12:00 AM` and `5:29 AM IST` resolves to the *previous* day in UTC—assigning midnight snacks or early airport/train travel to yesterday and corrupting today's starting allowance.
- **Mitigation:**
  1. All date defaults and cycle boundaries explicitly use **`Asia/Kolkata` (`IST`)** (`Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })` on the client and `ZoneInfo("Asia/Kolkata")` in FastAPI).
  2. `spent_date` is stored and queried as an explicit `YYYY-MM-DD` local date string/column, never inferred from UTC timestamps.

### Risk 7: Local SQLite Data Loss & Phone-to-Laptop Access Gap (Operational Risk)
- **The Downside:** A local-only `tracker.db` file on one machine cannot be reached from your phone while commuting unless hosted, and accidental file deletion would erase historical months.
- **Mitigation:**
  1. **Portable Database Layer:** SQLAlchemy uses `DATABASE_URL` (defaulting to local `sqlite:///./tracker.db` for zero-setup local usage, and switching cleanly to free-tier cloud PostgreSQL like Supabase/Neon when you want 24/7 mobile + laptop sync).
  2. **1-Click JSON Backup/Restore & CSV Export:** Built into `Settings` so you can back up or migrate your entire multi-month ledger anytime.
  3. **Mobile-Responsive PWA Shell:** Designed down to `360px` mobile viewports with `44px` touch hit targets so it works seamlessly on mobile browsers or LAN/cloud deployments.

### Risk 8: Custom SVG Chart Edge Cases (Visual Scaling & Accessibility Risk)
- **The Downside:** Following Hallmark's `data-viz.md` (bespoke inline SVGs instead of a chart library) avoids bundle bloat and AI slop, but naive hand-rolled SVGs can break when a user logs ₹0 across an entire month (division-by-zero on max Y scale), logs an outlier ₹2,500 spike (squashing normal ₹80 bars to `1px`), or uses screen readers.
- **Mitigation:**
  1. **Safe Scale Guards:** Y-axis domain defaults to `max(150_00, maxDailySpend, currentAllowance)` so zero-spend days still render a clean scale, and extreme spikes annotate their value cleanly without overflowing the viewBox.
  2. **Accessible Markup:** Every SVG includes `<svg role="img" aria-labelledby="...">`, `<title>`, `<desc>`, and tabular HTML summary figures right below the chart (`Dusk`'s ruled tally pattern).

### Risk 9: Dual-Process Dev Friction on Windows PowerShell (Developer Experience Risk)
- **The Downside:** Running `.venv` FastAPI and Vite separately can introduce CORS errors, port collisions, or schema drift between Python and TypeScript.
- **Mitigation:**
  1. **Vite Dev Proxy + Unified Prod Serving:** Vite proxies `/api/*` to `http://127.0.0.1:8000` during development (zero CORS headaches), and FastAPI mounts `frontend/dist` in production so the entire app can also run from a single `.venv\Scripts\uvicorn` command.
  2. **Helper Startup Script (`start.ps1`):** A clean PowerShell launcher starts/checks both services cleanly on Windows.

---

## 6. Phased Execution Plan (Upon Your Go-Ahead)

### Phase 1: Backend Foundation & Rolling Math Engine (`.venv` + FastAPI)
1. Install backend dependencies in `.venv` (`fastapi`, `uvicorn`, `sqlalchemy`, `pydantic`, `pytest`, `httpx`, `tzdata`).
2. Implement `models.py` (`UserSettings`, `BudgetCycle`, `Transaction`) with integer paise constraints and automatic seeding of the active month's cycle (`₹10,000` net pool, `₹3,000` Food & Travel).
3. Implement `services/allowance.py` with exact rolling daily allowance calculation, live tomorrow projection, pool overrun spillover, and historical month aggregation.
4. Write `tests/test_allowance_math.py` & `tests/test_api.py` verifying:
   - Your exact benchmark (`₹3,000` / 30 days → Day 1 spend `₹25` → Day 2 allowance `₹102.59`).
   - Multi-day underspend, overspend, `₹0` floor clamping, backdated entries, and 28/30/31-day cycles.

### Phase 2: Hallmark Design System Scaffold (`frontend/`)
1. Scaffold Vite + React + TypeScript in `frontend/`.
2. Create `tokens.css` and `base.css` directly from Hallmark's `Dusk` (and optional `Almanac` light mode) OKLCH token specifications, including the mandatory Hallmark CSS stamp, `:focus-visible` states, `tabular-nums`, and `prefers-reduced-motion` rules.
3. Build reusable primitives (`TopBar`, `StateRegion` with loading/empty/error/full states, inline undo banner).

### Phase 3: Core Screens & Bespoke Inline SVG Visualizations
1. **Overview Screen:**
   - Signature Rolling Daily Allowance strip (`Today's Allowance`, `Spent Today`, `Remaining Today`, `Tomorrow's Projection`).
   - Inline `QuickLogBar` with Bangalore presets (`Chai`, `Meal`, `Metro`, `Auto`, `Other`), pool selector (`Food & Travel` vs. `General`), and `Today / Yesterday / Date` selector.
   - `PoolSplitBar` (inline SVG stacked horizontal bar for the ₹10,000 monthly pool: Spent vs. Saved).
   - `DailyStripChart` (inline SVG 30-day bar strip + rolling allowance reference line + ruled 4-figure tally).
   - Recent transactions table with inline edit/delete + undo.
2. **Ledger Screen:** Full monthly table with URL-synced search, pool filter, category filter, and date range summary.
3. **History & Savings Screen:** Multi-month Spent vs. Saved inline SVG comparison chart, all-time cumulative savings tally, month-by-month archive cards, and past-cycle ledger inspection.
4. **Settings Screen:** Configure Net Pool (`₹10,000`), Food & Travel budget (`₹3,000`), cycle length mode (`Actual Calendar Days` vs. `Fixed 30 Days`), optional daily windfall cap, theme switcher (`Dusk` dark slate / `Almanac` light ledger), and 1-click CSV/JSON export & backup restore.

### Phase 4: Verification, Hallmark Audit & Git Commit
1. Run `pytest` inside `.venv` and `tsc --noEmit` + `vite build` in `frontend/`.
2. Audit all CSS/TSX against Hallmark's `app screen` Floor & Data-Viz gates (0 literal hexes outside `:root`, 0 eyebrows/tracked-caps, 0 `transition: all`, full 4-state async coverage, responsive check at `375px`, `768px`, `1280px`, and `1920px`).
3. Launch the running app, verify live flows end-to-end, and create clean Git commits under `Arpan <arpanmallik173@gmail.com>`.

---

## 7. Ready for Review — Decisions Before Build

Before I begin writing application code, please confirm:
1. **Go-ahead on this architecture:** FastAPI + SQLite in `.venv` paired with React + TypeScript + Vite styled under Hallmark's `app screen` spec.
2. **Default Hallmark Theme Preference:** Would you like **`Dusk`** (dark slate + bone wells, built for financial close/reconciliation) as the default with **`Almanac`** (light cool-slate printed ledger with `IBM Plex Mono` figures) as a 1-click light-mode toggle, or vice versa?
