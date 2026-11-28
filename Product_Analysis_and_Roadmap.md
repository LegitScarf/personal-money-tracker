# Personal Money Tracker — Product Analysis, Design & Implementation Roadmap

## 1. Executive Summary

This document presents a holistic analysis of your personal money tracker web application, tailored to a **₹10,000 monthly net discretionary pool** (received on the last day of each month after PG rent and investments) with a dedicated **₹3,000 Food & Travel envelope** governed by a **rolling daily allowance**.

The core value proposition is **daily behavioral clarity**: instead of discovering on the 25th of the month that your ₹3,000 food and travel budget is exhausted, the app answers one question every morning in under two seconds:

> *"How much can I guiltlessly spend on food and travel today, and how is my overall ₹10,000 pool doing?"*

---

## 2. Core Financial Model & Math Engine

### 2.1 The Two-Tier Money Model
To accurately show **how much you spent and saved** each month, the app must track the full **₹10,000 net pool**, not just the ₹3,000 food/travel slice:

| Pool / Envelope | Monthly Allocation | Behavior |
| :--- | :--- | :--- |
| **Food & Travel (Tracked Daily)** | **₹3,000** | Governed by the Rolling Daily Allowance. Tracks daily meals, chai/coffee, groceries, metro, cab/auto, etc. |
| **Other / General Pool** | **₹7,000** | Covers non-daily discretionary spending (shopping, subscriptions, outings, emergencies). |
| **Monthly Savings (Net)** | **Computed** | `₹10,000 − (Food & Travel Spent + Other Spent)`. Can also track Food & Travel surplus separately. |

> **Why this matters:** If you only track ₹3,000, the dashboard cannot tell you your true monthly savings out of ₹10,000. Treating ₹3,000 as a strict *sub-envelope* inside the ₹10,000 net pool keeps daily tracking focused while making monthly savings reports accurate.

---

### 2.2 The Rolling Daily Allowance Formula

Your requirement states:
- Base assumption: ₹3,000 / 30 days = **₹100/day**.
- If you spend ₹25 today, the remaining ₹75 is divided equally across the remaining days of the month.

#### Canonical Formula
At the start of any day $d$ (where $d \in \{1, 2, \dots, N\}$ and $N$ is the total number of days in the cycle):

$$\text{Daily Allowance}_d = \frac{B - S_{\text{before } d}}{N - d + 1}$$

Where:
- $B$ = Monthly Food & Travel budget (e.g., `₹3,000`)
- $S_{\text{before } d}$ = Total Food & Travel spent from Day $1$ through Day $d - 1$
- $N - d + 1$ = Remaining days in the cycle, **including today**

And **Remaining for Today** (live as you log expenses during day $d$) is:

$$\text{Remaining Today}_d = \text{Daily Allowance}_d - S_{\text{today } d}$$

#### Proof of Equivalence to Your Example
- **Day 1 ($d = 1, N = 30$):**
  - $\text{Daily Allowance}_1 = \frac{3000 - 0}{30} = ₹100.00$
  - You spend **₹25** today. Unspent today = `₹75`.
- **Day 2 ($d = 2, N = 30$):**
  - $\text{Daily Allowance}_2 = \frac{3000 - 25}{29} = \frac{2975}{29} \approx ₹102.59$
  - Notice that $₹100 + \frac{₹75}{29} = ₹102.59$. The formula automatically redistributes unspent (or overspent!) amounts equally across all remaining days.
- **Day 3 ($d = 3$):** Suppose on Day 2 you spent **₹150** (overspent by `₹47.41`):
  - $S_{\text{before } 3} = 25 + 150 = ₹175$
  - $\text{Daily Allowance}_3 = \frac{3000 - 175}{28} = \frac{2825}{28} \approx ₹100.89$

#### Key Edge Cases to Handle
1. **Calendar Days vs. Fixed 30 Days:**
   - Since you receive your salary on the **last day of every month**, a natural billing cycle runs from the **1st to the last day of the month** (28, 29, 30, or 31 days) — or from salary-credit timestamp to next salary-credit timestamp.
   - **Recommendation:** Default $N$ to the actual number of days in the current month (e.g., `30` in Nov, `31` in Dec, `28/29` in Feb) so the budget ends cleanly on salary day, with a user setting to lock $N = 30$ if preferred.
2. **Zero or Negative Remaining Budget (Exhausted Pool):**
   - If $S_{\text{before } d} \ge B$, the formula yields $\le 0$.
   - **Behavior:** Clamp `Daily Allowance` display to `₹0` and show a clear **"Over Budget by ₹X"** badge, automatically deducting the overage from the `₹7,000` General Pool (or Net Savings) so the ₹10,000 math never breaks.
3. **Last Day of the Month ($d = N$):**
   - Remaining days = `1`. Today's allowance equals the exact remaining Food & Travel balance ($B - S_{\text{before } N}$). Any unspent amount at midnight becomes **Food & Travel Savings** for that month.
4. **Backdated Transactions:**
   - If you forget to log a ₹60 auto ride yesterday and log it today, the formula recomputes cleanly from `transactions` summed by date—no brittle mutable daily counters to go out of sync.

---

## 3. Comprehensive Feature Analysis

### 3.1 Core MVP Features
1. **Cycle & Budget Engine**
   - Automatic monthly cycle creation anchored to the last day of each month.
   - Configurable monthly net income (`₹10,000`), Food & Travel cap (`₹3,000`), and cycle start rule.
2. **Today's Allowance Hero Widget**
   - Shows **Today's Starting Allowance** (e.g., `₹102.59`), **Spent Today** (`₹25`), and **Remaining Today** (`₹77.59`).
   - Visual status indicator:
     - **Green:** Under today's allowance
     - **Amber:** Within 15% of today's limit
     - **Red:** Exceeded today's allowance (shows tomorrow's projected impact, e.g., *"Tomorrow's allowance drops to ₹98.20"*)
3. **1-Tap Quick Expense Logging**
   - Built for Bangalore daily life: quick-select chips for **Breakfast/Lunch/Dinner**, **Chai/Snacks**, **Metro/Bus**, **Auto/Cab**, and **Other**.
   - Minimal friction: Amount (numeric keypad focus) → Category → Optional Note → Save (under 3 seconds).
   - Toggle between **Food & Travel (₹3k)** and **General Pool (₹7k)**.
4. **Clean Multi-Section Dashboard**
   - **Section A — Daily Pulse:** Today's Allowance gauge, Remaining Monthly Food & Travel balance, Days left in cycle.
   - **Section B — This Month's Snapshot:** Total Spent (`Food & Travel` + `Other`), Projected/Current Savings out of ₹10,000, and a **Burn-Rate Chart** (ideal linear pace vs. actual cumulative spend).
   - **Section C — Recent Activity:** Filterable list of transactions with quick edit/delete.
5. **Previous Months & Savings History**
   - Dedicated **History / Analytics** view comparing past months side-by-side:
     - Total Net Pool (`₹10,000`)
     - Food & Travel Spent vs. `₹3,000` Target
     - General Pool Spent vs. `₹7,000`
     - **Net Saved** (`₹` and `%` of ₹10k)
   - Cumulative **Total Saved All-Time** counter to reinforce positive habits.

### 3.2 High-Value Enhancements (Post-MVP)
- **End-of-Month Surplus Choice:** When a month ends with unspent Food & Travel money, choose whether to **Sweep to Savings** (recommended default) or **Rollover** into next month.
- **Recurring Fixed Reminders:** Optional one-click confirmation for recurring small items (e.g., monthly Metro pass, Wi-Fi/mobile recharge from the ₹7k pool).
- **CSV / JSON Export:** Own your financial data with one-click export for personal spreadsheets or tax/review purposes.
- **PWA (Installable Web App):** Add to Android/iOS home screen so it opens like a native app right after paying via UPI.

---

## 4. UI/UX & Design System

### 4.1 Design Philosophy
- **Calm Financial Clarity:** Avoid cluttered banking tables or overwhelming charts. Every screen should answer one primary question.
- **Mobile-First, Desktop-Ready:** Most expenses are logged on the go (at a darshini, metro station, or after an auto ride), while monthly reviews often happen on a laptop. Design mobile-first (bottom nav / floating `+` button) that expands cleanly to a 2-column or 3-column grid on desktop.

### 4.2 Visual & Typography Guidelines
- **Theme:** Clean light mode with an optional dark mode (using neutral slate backgrounds `#F8FAFC` light / `#0F172A` dark, crisp card surfaces, subtle `1px` borders).
- **Accent & Semantic Colors:**
  - Primary Brand: Deep Indigo / Emerald (`#10B981` for savings/healthy pace)
  - Warning: Warm Amber (`#F59E0B` when approaching daily limit)
  - Overspend: Coral Red (`#EF4444` when over daily/monthly cap)
- **Typography:**
  - Sans-serif UI font (`Inter` or `Plus Jakarta Sans`).
  - **Mandatory `font-variant-numeric: tabular-nums`** on all `₹` figures so numbers align vertically and don't jitter during updates.
  - Indian numbering format (`en-IN`, e.g., `₹10,000`, `₹3,000`).

### 4.3 Information Architecture (4 Clean Sections)
1. **Overview (Dashboard):** Today's Allowance card, This Month's ₹10k Breakdown (Spent vs. Saved), Pace Chart, Last 5 Transactions.
2. **Transactions:** Full searchable/filterable ledger for the current month (filter by Pool: Food & Travel vs. General, or by Category).
3. **History & Savings:** Month-by-month cards + bar chart comparing *Spent vs. Saved* across all previous months, plus drill-down into any past month's ledger.
4. **Settings:** Configure Net Pool (`₹10,000`), Daily Envelope (`₹3,000`), Salary Day (last day of month), Categories, and Data Export.

---

## 5. Tech Stack Recommendation

For a solo engineer building a fast, reliable, zero-maintenance personal finance web app, the following stack balances **developer velocity**, **type safety**, and **₹0 hosting cost**:

### 5.1 Recommended Stack

| Layer | Technology | Why This Choice |
| :--- | :--- | :--- |
| **Framework** | **Next.js (App Router) + TypeScript** | Unified frontend + API/Server Actions, great routing for dashboard sections, and strict type safety for financial math. |
| **Styling & UI** | **Tailwind CSS + shadcn/ui** | Rapid, clean, accessible components (cards, dialogs, drawers, tables) that you own directly in your codebase. |
| **Charts** | **Recharts** (or **Tremor**) | React-native, responsive charts for the monthly burn-rate line chart and multi-month Spent vs. Saved bar chart. |
| **Database** | **PostgreSQL (Supabase or Neon)** | Reliable relational ACID storage for financial records; generous free tier; accessible from both phone and laptop. |
| **ORM** | **Drizzle ORM** | Lightweight, SQL-first, zero-overhead TypeScript ORM with clean schema migrations. |
| **Auth** | **Supabase Auth** (or **Auth.js** Magic Link / Google) | Single-user personal data still needs authentication so your ledger is private on the public web. |
| **Hosting** | **Vercel** | Zero-config deployment from GitHub, automatic HTTPS, fast edge network. |
| **Testing** | **Vitest** | Fast unit tests specifically for the Rolling Daily Allowance math and edge cases. |

> **Lightweight Alternative (Local-First / Offline):** If you prefer not to host a cloud database, you can build with **Vite + React + TypeScript + IndexedDB (Dexie.js)** as a pure client-side PWA with JSON backup. However, a cloud Postgres DB (Supabase/Neon) is strongly recommended so your phone and laptop stay seamlessly in sync.

### 5.2 Core Data Model (Database Schema)

Keeping the schema minimal ensures the rolling math is always derived from ground-truth transactions:

```text
users
  - id (uuid, PK)
  - email (text)
  - default_net_income (integer, default: 1000000)   -- stored in paise (₹10,000 = 1,000,000)
  - default_daily_budget (integer, default: 300000) -- stored in paise (₹3,000 = 300,000)
  - use_fixed_30_days (boolean, default: false)

budget_cycles
  - id (uuid, PK)
  - user_id (uuid, FK -> users.id)
  - month_key (text, e.g., "2026-11")
  - start_date (date)
  - end_date (date)
  - net_income_paise (integer)
  - food_travel_budget_paise (integer)
  - status (enum: 'active' | 'closed')

transactions
  - id (uuid, PK)
  - user_id (uuid, FK -> users.id)
  - cycle_id (uuid, FK -> budget_cycles.id)
  - pool (enum: 'food_travel' | 'general')
  - category (text, e.g., 'Food', 'Travel', 'Shopping', 'Other')
  - amount_paise (integer)
  - spent_at (date)
  - note (text, nullable)
  - created_at (timestamp)
```

> **Engineering Best Practice:** Store all currency amounts as **integers in paise** (`₹100.50` → `10050`) to completely eliminate floating-point rounding bugs (`0.1 + 0.2 !== 0.3`). Format back to `₹` only at the UI layer.

---

## 6. Implementation Roadmap

### Phase 1: Foundation & Financial Math Engine (Days 1–2)
- Initialize Next.js + TypeScript + Tailwind + shadcn/ui project.
- Set up PostgreSQL (Supabase/Neon) and Drizzle ORM with the 3 core tables (`users`, `budget_cycles`, `transactions`).
- Implement pure, framework-agnostic TypeScript functions for:
  - Cycle date boundary calculation (last day of month salary anchor).
  - `calculateRollingAllowance(budget, transactions, targetDate, totalDays)`.
  - Monthly summary (`foodTravelSpent`, `generalSpent`, `netSaved`).
- Write **Vitest** unit tests covering Day 1, underspend rollover, overspend compression, zero-balance clamping, and 28/30/31-day months.

### Phase 2: Core Logging & Dashboard MVP (Days 3–5)
- Implement Authentication (Google / Magic Link) and Row-Level Security / user scoping.
- Build the **Quick-Add Expense Drawer/Modal** with Bangalore-centric presets (Food, Chai/Snacks, Metro, Auto/Cab, Other) and pool toggle (`Food & Travel` vs. `General`).
- Build the **Overview Dashboard**:
  - Today's Allowance Hero Card (with live remaining amount + tomorrow's projection).
  - This Month's ₹10,000 Pool Summary (Spent vs. Saved progress bars).
  - Cumulative Burn-Rate Chart (Actual spend vs. Ideal ₹100/day trajectory).
  - Recent Transactions list with edit/delete.

### Phase 3: Multi-Month History & Analytics (Days 6–7)
- Build the **Transactions** page with search, date filters, and pool/category filtering.
- Build the **History & Savings** page:
  - Month-over-Month Bar Chart (Total Spent vs. Total Saved per month).
  - Monthly archive cards showing Food & Travel efficiency and Net Savings %.
  - Drill-down view to inspect any previous month's transactions.
- Implement automatic cycle rollover when a new month begins.

### Phase 4: Polish, PWA & Deployment (Days 8–9)
- Add **Settings** page (adjust ₹10,000 / ₹3,000 targets, toggle 30-day vs. calendar-day mode, CSV export).
- Configure PWA manifest & icons so the web app installs cleanly on mobile home screens.
- Deploy to Vercel, verify mobile responsiveness, and test end-to-end flows with real sample data.
