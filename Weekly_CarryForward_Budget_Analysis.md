# Weekly Carry-Forward Budget Analysis (January 2027 Rollout)

> **Purpose:** Technical and product analysis for migrating **Salary Ledger** from *monthly equal-redistribution* (₹3,000 : ₹7,000) to *weekly carry-forward* budgeting (₹4,000 : ₹6,000, split into 4 × ₹1,000 weeks) starting **January 2027 (`2027-01`)**.

---

## 1. Current State vs. Proposed Model

### Current Implementation (Live in Production)
- **Monthly Pool Split:** Default `₹10,000` (`1,000,000` paise) split **30 : 70** → `₹3,000` Food & Travel (`DEFAULT_FOOD_TRAVEL_PAISE = 300_000`) and `₹7,000` Others/General.
- **Allowance Formula** (`backend/app/services/allowance.py` → `calculate_day_allowance_paise`):
  $$\text{remaining\_days} = \max(1,\; N - d + 1)$$
  $$A_d = \max\!\left(0,\; \operatorname{round\_half\_up}\!\left(\frac{B_d - S_{<d}}{\text{remaining\_days}}\right)\right)$$
  Every underspend or overspend on Day $d$ is **redistributed equally** across all remaining days of the month.
- **Live Database Snapshot (as of 2026-12-28):**
  - `user_settings`: `net_pool = ₹10,000`, `food_travel_budget = ₹3,000`, `use_fixed_30_days = False`, `daily_cap = None`.
  - `budget_cycles`:
    - `2026-12` (`active`, `ft = ₹3,000`, `nominal_days = 31`) — all 66 transactions cleared (`0` remaining); `2` additional income rows remain.
    - `2027-01` (`active`, `ft = ₹3,000`, `nominal_days = 31`) — **already created** in Neon with `0` transactions and `0` incomes.
  - `loan_records`: `8` records (untouched).

### Proposed Model (Effective January 2027)
1. **Monthly Split Ratio `4000 : 6000` (40% : 60%):**
   - **Food & Travel:** `₹4,000` (`400,000` paise) — 40% of `₹10,000`.
   - **Other Essential Categories (General Pool):** `₹6,000` (`600,000` paise) — 60% of `₹10,000`.
2. **4-Week Allocation:**
   - The `₹4,000` Food & Travel budget is split equally across **4 weeks = `₹1,000` (`100,000` paise) per week**.
   - Base daily spend is computed **per week** (`₹1,000 / days_in_week`).
3. **Additive Day-to-Day Carry-Forward (No Equal Redistribution):**
   - Whatever remains unspent (or overspent) on Day $k$ is **added directly to Day $k+1$'s budget**, rather than smeared across the rest of the month/week.

---

## 2. Exact Mathematical Model

For a given week $w \in \{1, 2, 3, 4\}$ containing $L_w$ days with weekly budget $W_w$ (base `100,000` paise = `₹1,000.00`):

### 2.1 Base Daily Allocation (Exact Paise Conservation)
Because `100,000 / 7 = 14,285.714...` paise (`₹142.86`), naive rounding causes a 2-paise drift (`7 × 14,286 = 100,002`). To guarantee $\sum_{k=1}^{L_w} b_{w,k} = W_w$ to the exact paise:

```python
base_floor = W_w // L_w          # 14,285 paise for 7-day week
remainder  = W_w % L_w           # 5 paise for 7-day week
# Days 1..remainder receive (base_floor + 1); remaining days receive base_floor
b[k] = base_floor + (1 if k <= remainder else 0)
```
For a 7-day week (`₹1,000`):
- Days 1–5: `₹142.86` (`14,286` paise)
- Days 6–7: `₹142.85` (`14,285` paise)
- Exact sum: `5 × 14,286 + 2 × 14,285 = 100,000` paise (`₹1,000.00`).

### 2.2 Day-to-Day Carry-Forward Recurrence
Let $\text{Carry}_{w,k}$ be the balance carried into day $k$ of week $w$:

$$A^{\text{raw}}_{w,k} = b_{w,k} + \text{Carry}_{w,k} + \text{Income}_{w,k}$$
$$R_{w,k} = A^{\text{raw}}_{w,k} - \text{Spent}_{w,k}$$
$$\text{Carry}_{w,k+1} = R_{w,k}$$

> **Closed-form identity:** Within a week (with $\text{Carry}_{w,1} = 0$),
> $$A^{\text{raw}}_{w,k} = \sum_{j=1}^{k} (b_{w,j} + \text{Income}_{w,j}) - \sum_{j=1}^{k-1} \text{Spent}_{w,j}$$
> Today's allowance equals **cumulative base budget unlocked up through today minus everything spent earlier this week**.

### 2.3 Worked Example (7-Day Week, ₹1,000 Budget)

| Day | Base ($b_k$) | Carry-In | Today's Budget ($A_k$) | Spent | Remaining ($R_k$) → Next Day Carry |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Day 1 | ₹142.86 | ₹0.00 | **₹142.86** | ₹80.00 | **+₹62.86** |
| Day 2 | ₹142.86 | +₹62.86 | **₹205.72** | ₹120.00 | **+₹85.72** |
| Day 3 | ₹142.86 | +₹85.72 | **₹228.58** | ₹300.00 | **−₹71.42** *(overspent)* |
| Day 4 | ₹142.86 | −₹71.42 | **₹71.44** | ₹71.44 | **₹0.00** |
| Day 5 | ₹142.86 | ₹0.00 | **₹142.86** | ₹350.00 | **−₹207.14** *(heavy overspend)* |
| Day 6 | ₹142.85 | −₹207.14 | **−₹64.29** *(shown as ₹0.00, ₹64.29 deficit)* | ₹0.00 | **−₹64.29** |
| Day 7 | ₹142.85 | −₹64.29 | **₹78.56** | ₹50.00 | **+₹28.56** *(week-end surplus)* |

*Check:* Total spent = `80 + 120 + 300 + 71.44 + 350 + 0 + 50 = ₹971.44`. Remaining = `₹28.56`. Total = **`₹1,000.00`** exact.

---

## 3. Four Design Decisions Required Before Implementation

Before writing code, these four edge cases need a clear choice:

### Decision 1: How to Map 31 Days (January 2027) into 4 Weeks?
Four 7-day weeks cover `28` days, leaving **3 extra days in January** (2 in 30-day months, 1 in leap Feb, 0 in non-leap Feb).

| Option | Jan 2027 Week Ranges | Days / Week | Base Daily Rate (₹1,000/wk) | Trade-off |
| :--- | :--- | :---: | :--- | :--- |
| **A. Extended Week 4** *(Recommended)* | W1: 1–7, W2: 8–14, W3: 15–21, **W4: 22–31** | `7, 7, 7, 10` | W1–W3: `₹142.86`, W4: `₹100.00` | Familiar 7-day weeks for W1–W3; exact `₹4,000` total; W4 is tighter (`₹100/day`). |
| **B. Balanced 4 Buckets** | W1: 1–8, W2: 9–16, W3: 17–24, W4: 25–31 | `8, 8, 8, 7` | W1–W3: `₹125.00`, W4: `₹142.86` | Smooth daily rate all month; exact `₹4,000` total; weeks are 8 days instead of 7. |
| **C. Fixed 28d + Buffer Days** | W1–W4: 1–28, Days 29–31: ₹0 base | `7, 7, 7, 7 (+3)` | W1–W4: `₹142.86`, D29–31: `₹0` | Strict 7-day weeks; Days 29–31 rely entirely on prior surplus. |

> **Recommendation:** **Option A** if you want clean 7-day boundaries for Weeks 1–3, or **Option B** if you want a steady daily pace without a sharp drop in Week 4.

### Decision 2: What Happens at a Week Boundary (Day 7 → Day 8)?
When Week 1 ends with a surplus (say `+₹180`) or a deficit (say `−₹120`):

| Option | Week-End Surplus (`> 0`) | Week-End Deficit (`< 0`) | Best For |
| :--- | :--- | :--- | :--- |
| **A. Hard Weekly Reset** *(Recommended)* | Locked as **Weekly Savings** (does not inflate Week 2). Week 2 starts fresh at `₹1,000`. | Either **(A1)** deducts from Week 2's `₹1,000` so monthly F&T stays ≤ `₹4,000`, or **(A2)** spills into General pool. | Enforcing strict weekly discipline and locking savings early. |
| **B. Continuous Carry Across Weeks** | Carries into Week 2 Day 1 on top of its base. | Carries into Week 2 Day 1 as a debt. | Treating the month as one continuous carry-forward stream with weekly milestones. |

### Decision 3: Negative Carry-Forward (Heavy Overspend)
- **Recommended:** Keep **signed carry-forward** internally (`Carry_{k+1} = A_raw - Spent`), while displaying `effective_allowance_paise = max(0, A_raw)` and surfacing a clear `"Deficit: −₹64.29"` badge when `A_raw < 0`.
- Dropping negative carry would silently break the `₹1,000`/week cap.

### Decision 4: Ratio Lock vs. Explicit Amounts
- Currently `UserSettings` stores explicit `net_pool_paise` and `food_travel_budget_paise`.
- **Recommended:** Change the default `DEFAULT_FOOD_TRAVEL_PAISE` from `300_000` (`₹3,000`) to `400_000` (`₹4,000`) so default split is `4000:6000` (40:60), and add a **"40:60 Split"** quick-apply helper in `SettingsView` while still allowing custom amounts if your monthly pool ever changes.

---

## 4. Handling Interactions with Existing Features

| Feature | Current Behavior | Behavior Under Weekly Carry-Forward |
| :--- | :--- | :--- |
| **Additional Income (`food_travel`)** | Added to `budget_on_day` from `received_date` onward; divided across remaining month days. | Added directly to the active week's pool on `received_date` (immediately boosts that day's available balance and carries forward). |
| **Additional Income (`general`)** | Increases `general_budget_paise` (₹6,000 + income). | **Unchanged.** |
| **Optional Daily Cap (`daily_cap_paise`)** | Caps `effective_allowance_paise`; excess becomes `locked_surplus_daily_paise`. | Still supported: caps `effective_allowance_paise` for display, while locking excess carry-forward into savings if enabled. |
| **Food & Travel Overrun Spillover** | Monthly F&T spend above `food_travel_budget_paise` reduces `general_effective_remaining_paise`. | **Unchanged at the cycle level** (`food_travel_overrun_paise = max(0, ft_spent - effective_ft_budget)`). |
| **Lending Tab (`loan_records`)** | Independent of daily allowance math. | **Unchanged.** |
| **Pre-Jan 2027 Cycles (`2026-12` & older)** | Uses monthly equal redistribution. | **Preserved** by storing `budget_mode` per `BudgetCycle` (`"monthly_rolling"` for `<= 2026-12`, `"weekly_carry_forward"` for `>= 2027-01`). |

---

## 5. Codebase Impact Map

### 5.1 Database & Schema Migration (Neon PostgreSQL + SQLite)
- **`backend/app/models.py`**:
  - Add to `UserSettings` and `BudgetCycle`:
    - `budget_mode: Mapped[str]` — `"monthly_rolling"` or `"weekly_carry_forward"` (default `"weekly_carry_forward"`).
    - `week_partition_mode: Mapped[str]` — `"extended_week4"` or `"balanced_4"` (default per Decision 1).
    - `week_rollover_mode: Mapped[str]` — `"reset_lock_savings"` or `"carry_across_weeks"` (default per Decision 2).
- **`backend/app/database.py`**:
  - **Important Production Caveat:** `Base.metadata.create_all(bind=engine)` does **not** add new columns to existing Neon PostgreSQL tables.
  - Add an idempotent schema-upgrade step inside `ensure_db_bootstrapped()` executing `ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS ...` and `ALTER TABLE budget_cycles ADD COLUMN IF NOT EXISTS ...` (with SQLite pragma fallback for local tests).
- **Live Data Migration for January 2027 (`2027-01`):**
  - Because `2027-01` **already exists** in Neon with `food_travel_budget_paise = 300_000`:
    1. Update `user_settings`: `food_travel_budget_paise = 400_000`, `budget_mode = 'weekly_carry_forward'`.
    2. Update `budget_cycles` where `month_key = '2027-01'`: `food_travel_budget_paise = 400_000`, `budget_mode = 'weekly_carry_forward'`.
    3. Keep `2026-12` as `budget_mode = 'monthly_rolling'` (and close it once January starts).

### 5.2 Backend Code Changes
1. **`backend/app/config.py`**:
   - Update `DEFAULT_FOOD_TRAVEL_PAISE = 400_000` (₹4,000).
   - Add `DEFAULT_BUDGET_MODE = "weekly_carry_forward"` and `WEEKS_PER_MONTH = 4`.
2. **`backend/app/schemas.py`**:
   - Add `BudgetMode = Literal["monthly_rolling", "weekly_carry_forward"]`.
   - Extend `SettingsRead` / `SettingsUpdate` / `CycleSummary` with `budget_mode` (and weekly policy fields + `weekly_food_travel_budget_paise`).
   - Extend `DailyPoint` with:
     - `week_index: int | None` (`1..4`)
     - `week_day_index: int | None` (`1..L_w`)
     - `base_daily_paise: int`
     - `carry_in_paise: int`
     - `carry_out_paise: int`
   - Extend `TodayPulse` with:
     - `week_index: int | None`, `week_total_days: int | None`, `week_day_index: int | None`
     - `week_budget_paise: int | None`, `week_spent_paise: int | None`, `week_remaining_paise: int | None`
     - `base_daily_paise: int`, `carry_in_paise: int`
3. **`backend/app/services/allowance.py`**:
   - Keep `calculate_day_allowance_paise()` for legacy `"monthly_rolling"` cycles.
   - Add `partition_month_into_4_weeks(start_date, end_date, partition_mode)` returning the 4 `(week_index, start_day, end_day, length)` slices.
   - Add `build_weekly_carry_forward_strip_and_today(...)` implementing the exact paise-conserving base + carry-forward recurrence.
   - Update `build_daily_strip_and_today(...)` to dispatch on `cycle.budget_mode`.
   - Update `build_cycle_summary(...)` so `base_daily_allowance_paise` reflects the active mode (e.g., `₹142.86` for a 7-day week).
4. **`backend/app/services/cycles.py` & `backend/app/routers/settings.py`**:
   - Copy `budget_mode` and weekly settings into newly created `BudgetCycle` rows.
   - Include new fields in `PATCH /api/settings`, `GET /api/settings/backup.json`, and `POST /api/settings/restore` (with backward-compatible defaults for v2 backups).

### 5.3 Frontend Code Changes
1. **`frontend/src/types/api.ts`**: Mirror all new backend schema fields.
2. **`frontend/src/views/OverviewView.tsx`**:
   - Display **Week context** in the header: e.g., `Remaining to spend today (Week 1 of 4 · Day 3 of 7, January 2027)`.
   - Show the exact breakdown: `Base ₹142.86 + Carry-in ₹62.86 = ₹205.72 available today`.
   - Add a `Week X remaining` row in the secondary KV list (`₹X left of ₹1,000.00 this week`).
   - Update "Tomorrow projected allowance" label/behavior when today is the last day of a week (e.g. if Hard Reset is chosen, show `Week 2 Day 1 starts fresh at ₹142.86`).
3. **`frontend/src/components/DailyStripChart.tsx`**:
   - Render subtle vertical dividers separating Weeks 1, 2, 3, and 4 with `W1`–`W4` labels.
   - Update chart title (`Weekly carry-forward food & travel strip`) and hover readout (`Base + Carry-in → Allowance vs Spent`).
4. **`frontend/src/components/QuickLogBar.tsx`**:
   - **Critical Fix:** Lines 92–112 currently calculate live preview using monthly equal redistribution (`remBudgetAfterDraft / remDaysTomorrow`).
   - Update for `weekly_carry_forward`: logging `₹X` today reduces tomorrow's carry-forward by `₹X` directly (`tomorrow = next_day_base + (today_remaining - draftPaise)`), unless today is the last day of a hard-reset week.
5. **`frontend/src/views/SettingsView.tsx`**:
   - Update fallback default F&T input to `4000` (`40:60`).
   - Add a **Budget calculation mode** selector (`Weekly carry-forward (4 × ₹1,000)` vs `Monthly equal redistribution`) and week boundary options.

### 5.4 Automated Tests
- **`backend/tests/test_allowance_math.py`**:
  - Retain all existing monthly-rolling tests (explicitly setting `budget_mode="monthly_rolling"`).
  - Add new test suite covering:
    1. Exact paise sum across 7-day and 10-day weeks (`sum(b) == 100,000`).
    2. Positive carry-forward accumulation across consecutive underspent days.
    3. Negative carry-forward (overspend) reducing the next day(s) and clamping displayed effective allowance at `0`.
    4. Week-boundary behavior (Hard Reset vs. Continuous Carry) between Day 7 and Day 8.
    5. Full January 2027 (`31` days, `4000:6000`) end-to-end strip and `TodayPulse` assertions.
    6. Additional income added mid-week (`received_date` in Week 2).
- **`backend/tests/test_api.py`**: Verify `PATCH /api/settings` switching modes and `GET /api/dashboard?month=2027-01`.

---

## 6. Recommended Rollout Plan for January 2027

1. **Confirm Decisions 1–2** (Week 4 partition: Option A vs. B; Week boundary: Hard Reset vs. Continuous Carry).
2. **Implement Backend + Idempotent Migration + Unit Tests** (`pytest` 100% green).
3. **Implement Frontend UI + Live Projection + `npm run build` verification**.
4. **Update Neon Production State** (`user_settings` and `2027-01` cycle updated to `₹4,000` Food & Travel + `weekly_carry_forward`; `2026-12` left on `monthly_rolling` and closed on Jan 1).
5. **Deploy to Vercel** and verify `/api/dashboard?month=2027-01` shows `Week 1 of 4`, `₹1,000/week`, and exact Day 1 carry-forward math.
