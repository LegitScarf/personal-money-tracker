# Salary Ledger — Monthly Money Tracker

Personal monthly spending & rolling daily allowance tracker designed for a **₹10,000 monthly net pool** (received on the last day of each month) with a **₹3,000 Food & Travel rolling daily envelope**.

## Architecture

- **Backend (`.venv` / Python 3.14):** FastAPI + SQLAlchemy 2.0 + Pydantic v2 + SQLite (`backend/tracker.db`, configurable via `TRACKER_DATABASE_URL`), storing all monetary values in exact integer **paise** and anchoring calendar boundaries to **`Asia/Kolkata` (`IST`)**.
- **Frontend (`frontend/`):** React 19 + TypeScript + Vite styled under **Hallmark v2.0.0** (`scope: app`, **`Dusk`** slate/smoked-glass/bone-well theme by default with 1-click **`Almanac`** light ledger toggle) and bespoke zero-dependency inline SVG charts.

## Quick Start (Windows PowerShell)

### Single-Command Unified Mode (FastAPI serving built SPA on port 8000)
```powershell
.\start.ps1
```
Open `http://127.0.0.1:8000`.

### Hot-Reload Development Mode (FastAPI `:8000` + Vite `:5173`)
```powershell
.\start.ps1 -Dev
```
Open `http://127.0.0.1:5173`.

## Running Tests

```powershell
$env:PYTHONPATH = "$PWD\backend"
.\.venv\Scripts\python.exe -m pytest backend/tests -v
```
