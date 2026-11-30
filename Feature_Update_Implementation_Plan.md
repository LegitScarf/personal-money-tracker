# Feature Update Implementation Plan (v1.2)

## 1. Scope of Requested Changes

Based on a read-only check of your live Neon PostgreSQL database (`Cycle 2026-11 (closed): 2 transactions`, `Cycle 2026-12 (active): 0 transactions`), this plan covers all three modifications end to end:

1. **Purge November (`2026-11`) Records:** Delete all November records in Neon PostgreSQL (and remove the closed `2026-11` test cycle so it does not leave a phantom `₹10,000` unspent "savings" month in your History), plus add a reusable cycle reset/delete action in the app.
2. **Additional Monthly Income (`Food & Travel` or `General / Others`):** Allow logging extra income received during any month (bonus, reimbursement, cashback, gift, freelance) and routing it directly into either the **`Food & travel`** rolling envelope or the **`General / Others`** pool at your choice.
3. **Lending & Receivables Tracker ("Whom to Collect From"):** Add a dedicated **`Lending`** view showing everyone who owes you money, aggregated per person with itemized loan notes, partial or 1-click full settlement, optional liquidity visibility against your monthly cash pool, and a 1-click reminder summary copy button.

---

## 2. Detailed Feature & Math Design

### 2.1 Modification 1 — Deleting November (`2026-11`) Records Safely
- **Database Cleanup:** Delete the `2` November transactions and purge the closed `2026-11` test cycle in Neon so your ledger begins cleanly with your active **`December 2026 (`2026-12`)`** cycle (`₹10,000` pool, `0` transactions).
- **Preventing Auto-Recreation (`ensure_current_cycle` Fix):** Currently, `ensure_current_cycle()` checks `today_ist()` (`2026-11-30`) and creates `2026-11` if missing. We will update `ensure_current_cycle()` so that whenever an **active cycle already exists for the current or upcoming month** (like `2026-12`), it uses that active cycle and **never** recreates a deleted closing cycle.
- **Reusable UI Control:** Add `DELETE /api/cycles/{month_key}` (and a *"Clear transactions only"* option) in `History` / `Settings` with inline confirmation so you can wipe any test month in the future without touching SQL.

---

### 2.2 Modification 2 — Additional Monthly Income Engine

#### Data Model (`additional_incomes` Table)
Rather than mixing negative numbers into `transactions` (which would corrupt spending totals and category percentages), we introduce a dedicated table:

```text
additional_incomes
  - id (integer, PK)
  - cycle_id (integer, FK -> budget_cycles.id, ON DELETE CASCADE)
  - pool ('food_travel' | 'general')       -- user's choice of target envelope
  - source (varchar(48))                   -- e.g., 'Reimbursement', 'Bonus', 'Cashback', 'Gift', 'Other income'
  - amount_paise (integer, > 0)            -- stored in exact integer paise
  - received_date (date, IST)
  - note (varchar(200))
  - created_at (timestamptz)
```

#### Exact Rolling Math & Pool Equations
For a cycle with base `₹10,000` (`₹3,000` Food & Travel + `₹7,000` General):

1. **When Allocated to `Food & travel` (`pool = 'food_travel'`):**
   - **Date-Effective Budget ($B_d$):** On any day $d$ of the cycle, the effective Food & Travel budget is:
     $$B_d = B_{\text{base}} + \sum_{\substack{i \in \text{incomes} \\ \text{pool}(i) = \text{food\_travel} \\ \text{date}(i) \le d}} \text{amount\_paise}(i)$$
   - **Rolling Daily Allowance on Day $d$:**
     $$\text{Allowance}_d = \max\left(0, \text{round}\left(\frac{B_d - S_{\text{before } d}}{N - d + 1}\right)\right)$$
   - *Example:* If you receive `+₹420` on Day 10 of a 30-day cycle (`21` days remaining including Day 10) and route it to **Food & travel**, Days 1–9 keep their exact historical allowances, while Day 10 onward immediately gains **`+₹20.00/day`** across the remaining 21 days!
2. **When Allocated to `General / Others` (`pool = 'general'`):**
   - Increases the cycle's effective General pool budget:
     $$G_{\text{effective}} = G_{\text{base}} + I_{\text{general}}$$
   - Food & Travel's daily ₹100 base cap remains unchanged, while your General spending capacity and net pool grow by $I_{\text{general}}$.
3. **Updated Monthly Net Savings Identity:**
   $$\text{Effective Net Pool} = \text{Base Net Pool (₹10,000)} + I_{\text{food\_travel}} + I_{\text{general}}$$
   $$\text{Net Saved} = \text{Effective Net Pool} - (S_{\text{food\_travel}} + S_{\text{general}})$$

#### UI Integration (Zero Clutter)
- **Quick-Log Mode Switch (`QuickLogBar.tsx`):** A clean 2-option toggle right at the top of the Quick-Log bar: **`Log expense`** | **`Add income`**. Switching to `Add income` lets you enter Amount (`₹`), Target Envelope (`Food & travel` vs `General / Others`), Source (`Reimbursement`, `Bonus`, `Cashback`, `Gift`, `Freelance`), Note, and Date—showing a live preview of how much your daily allowance or General pool increases!
- **Overview & Ledger Visibility:** `Overview` shows `₹10,000 + ₹X added` when additional income exists in the cycle, and `Ledger` displays an **Additional income** section/filter with inline edit and undoable delete.

---

### 2.3 Modification 3 — Lending & Receivables Tracker ("People Who Owe Me")

#### Data Model (`loan_records` Table)
```text
loan_records
  - id (integer, PK)
  - person_name (varchar(64), indexed)     -- display name, e.g., "Rahul"
  - person_key (varchar(64), indexed)      -- normalized lowercase/trimmed key for grouping
  - principal_paise (integer, > 0)         -- original amount lent
  - repaid_paise (integer, >= 0)           -- cumulative amount collected back (<= principal_paise)
  - status ('open' | 'settled')
  - lent_date (date, IST)
  - settled_date (date, nullable)
  - note (varchar(200))                    -- e.g., "Dinner split at Meghana Foods", "Auto share"
  - created_at (timestamptz)
```

#### UI & Workflow (`Lending` Top-Bar View)
We add **`Lending`** to the top navigation bar (`Overview` · `Ledger` · `Lending` · `History` · `Settings` — 5 destinations, adhering to Hallmark's `<= 7` top-bar rule in `flow.md § App screens`):

1. **Dusk Ruled 4-Figure Lending Tally:**
   - **Total pending to collect:** Exact sum of `(principal_paise - repaid_paise)` across all open loans.
   - **People owing money:** Count of distinct people with open balances.
   - **Collected back (all-time / settled):** Total repaid amount.
   - **Liquid cash impact note:** Shows how much cash is currently tied up with friends alongside your active monthly savings.
2. **Inline "Record Money Lent" Bar:**
   - Fields: **Person name** (with `<datalist>` autocomplete from past borrowers so `"Rahul"` never splits into duplicates), **Amount (`₹`)**, **Date (`Today` / `Yesterday` / picker)**, and **Reason / Note**.
3. **Person-Grouped Collection Sheet (Signature Object of `Lending`):**
   - Groups all open items by **Person**, sorted by highest amount owed first:
     - Shows **Person Name**, **Total Owed (`₹`)**, number of open items, and a **1-click `Copy reminder`** button (copies clean text like `"Hi Rahul, quick reminder for ₹550 pending (₹200 Auto on 3 Dec, ₹350 Lunch on 8 Dec)"`).
     - Expandable/visible itemized rows underneath each person with:
       - **`Settle in full`** (1 click marks `repaid_paise = principal_paise`, `status = 'settled'`).
       - **`Partial return`** (inline input when someone pays back part of what they owe).
       - **`Edit` / `Delete` (with Undo)**.
4. **Filter Toggle (`Open tabs` vs `Settled history`):** Keeps the default screen laser-focused on people you still need to collect from, while preserving full settled history one click away.

---

## 3. Downside Risks & Concrete Mitigations

| # | Downside Risk Introduced | Concrete Mitigation in Our Implementation |
| :--- | :--- | :--- |
| **1** | **Live Production Postgres Schema Crash (`UndefinedColumn`):** SQLAlchemy's `Base.metadata.create_all()` creates *new* tables automatically in Neon, but does **not** alter *existing* tables. Modifying existing table columns carelessly would crash `/api/*` on Vercel. | Implement Additional Income (`additional_incomes`) and Lending (`loan_records`) as **new normalized tables** created cleanly by `create_all()`, plus an idempotent migration helper in `ensure_db_bootstrapped()` tested directly against Neon before deploy. |
| **2** | **Retroactive Daily Allowance Distortion:** Adding `+₹600` to `Food & travel` on Day 20 would rewrite Days 1–19's allowances if added blindly to Day 1's budget, falsifying past daily overspend/underspend markers. | Use **date-effective budget accrual ($B_d$)**: income received on `received_date` only expands the Food & Travel cap from `received_date` onward, dividing the boost cleanly across the remaining $N - d + 1$ days. |
| **3** | **Double-Counting Loan Repayments as "Income":** If a friend repays ₹500 and you log it under *Additional Income*, your monthly income and savings appear ₹500 higher than reality. | Keep **Lending (`loan_records`)** strictly separate from **Additional Income (`additional_incomes`)**. Settling a loan reduces your outstanding receivables without fabricating new income, reinforced by clear UI labels. |
| **4** | **Cash Liquidity Blindspot:** Lending ₹2,000 out of your bank account leaves ₹2,000 less liquid cash until repaid, even though it isn't personal spending. | Display a subtle **"Open receivables (`₹X` with `N` people)"** line inside the `Overview` summary card when `open_loans_paise > 0` so you always see both your budget balance and cash tied up in loans. |
| **5** | **Fragmented Person Names (`"Rahul"` vs `"rahul "`):** Typing slight casing/spacing variations creates duplicate person buckets for the same friend. | Normalize grouping via `person_key = " ".join(name.split()).casefold()` on the backend and provide an instant `<datalist>` person autocomplete in the frontend input. |
| **6** | **Partial Repayments Breaking Binary Checkboxes:** Friends frequently return ₹500 out of ₹800 first and ₹300 later; a simple boolean `is_paid` cannot represent partial collection. | Store integer `principal_paise` and `repaid_paise` (`0 <= repaid <= principal`), supporting both 1-click **Settle full remaining** and inline **Log partial return**. |
| **7** | **Deleted November Cycle Resurrecting Before Midnight on Nov 30:** Because `today_ist()` on Nov 30 is still `2026-11`, naive cycle bootstrap would recreate `2026-11` right after deletion even though `2026-12` is already active. | Update `ensure_current_cycle()` to respect any active cycle with `month_key >= current_month_key` (`2026-12`) without recreating deleted prior cycles. |
| **8** | **Backup / Export Data Loss:** Old JSON backup & CSV export endpoints only serialized `budget_cycles` and `transactions`, risking loss of `additional_incomes` and `loan_records` during backup/restore. | Upgrade `/api/settings/backup.json` and `/api/settings/restore` to **v2** (including `additional_incomes` per cycle and top-level `loans`, while remaining 100% backward-compatible with v1 backups). |
| **9** | **Hallmark `Dusk` Visual / Floor Regressions:** New forms and badges could introduce modal clutter, literal hex colors, or uppercase labels. | Enforce Hallmark `app screen` rules across all new components (`:root` OKLCH tokens only, sentence-case headers, `tabular-nums`, 4 async states, inline editing/disclosure instead of modals) verified automatically by `test_hallmark_and_spa.py`. |

---

## 4. Phased Execution Plan (Upon Your Approval)

1. **Step 1 — Backend Models, Math & Endpoints (`backend/`):**
   - Add `AdditionalIncome` and `LoanRecord` ORM models in `models.py` and Pydantic schemas in `schemas.py`.
   - Update `allowance.py` (`build_cycle_summary` and `build_daily_strip_and_today` with date-effective $B_d$) and fix `ensure_current_cycle()` in `cycles.py`.
   - Add `/api/incomes` CRUD, `/api/loans` CRUD + settle/partial-repay + person aggregation, `DELETE /api/cycles/{month_key}`, and v2 JSON backup/restore.
2. **Step 2 — Frontend Hallmark `Dusk` Views (`frontend/`):**
   - Upgrade `QuickLogBar.tsx` with the **`Log expense` / `Add income`** mode switch and live allowance boost preview.
   - Update `OverviewView.tsx`, `PoolSplitBar.tsx`, `LedgerView.tsx`, and `HistoryView.tsx` to display additional incomes, open receivables indicator, and cycle deletion.
   - Build `LendingView.tsx` (`Lending` tab in `TopBar.tsx`) with Dusk's 4-figure tally, person-grouped receivables list, autocomplete quick-add, partial/full settlement, and 1-click reminder copy.
3. **Step 3 — Purge November (`2026-11`) in Neon & Full Verification:**
   - Run automated `pytest` tests covering date-effective additional income math, person-grouped lending/partial settlement, cycle purge without resurrection, and Hallmark Floor compliance, plus `npm run build`.
   - Delete `2026-11` records (and closed test cycle) from Neon PostgreSQL and verify `2026-12` stands clean.
4. **Step 4 — Git Push & Vercel Production Deployment:**
   - Commit and push to `LegitScarf/personal-money-tracker` (`main`), monitor the Vercel production build to `READY`, and verify `/api/dashboard`, `/api/incomes`, and `/api/loans` live.
