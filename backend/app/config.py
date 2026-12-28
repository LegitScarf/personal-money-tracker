from __future__ import annotations

import hashlib
import os
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent
FRONTEND_DIST_DIR = REPO_ROOT / "frontend" / "dist"

DEFAULT_DB_PATH = BACKEND_DIR / "tracker.db"


def resolve_database_url() -> str:
    raw = os.getenv("TRACKER_DATABASE_URL", "").strip()
    if not raw:
        return f"sqlite:///{DEFAULT_DB_PATH.as_posix()}"
    if raw.startswith("postgres://"):
        return raw.replace("postgres://", "postgresql+psycopg://", 1)
    if raw.startswith("postgresql://"):
        return raw.replace("postgresql://", "postgresql+psycopg://", 1)
    return raw


DATABASE_URL = resolve_database_url()

DEFAULT_NET_POOL_PAISE = 1_000_000       # INR 10,000.00
DEFAULT_FOOD_TRAVEL_PAISE = 400_000      # INR 4,000.00 (4000:6000 split)
DEFAULT_BUDGET_MODE = "weekly_carry_forward"
WEEKS_PER_MONTH = 4

DEFAULT_QUICK_PRESETS = [
    {"label": "Chai", "amount_paise": 2000, "category": "Chai & snacks", "pool": "food_travel"},
    {"label": "Metro", "amount_paise": 4000, "category": "Metro & bus", "pool": "food_travel"},
    {"label": "Meal", "amount_paise": 8000, "category": "Meals", "pool": "food_travel"},
    {"label": "Auto", "amount_paise": 10000, "category": "Auto & cab", "pool": "food_travel"},
    {"label": "Groceries", "amount_paise": 15000, "category": "Groceries", "pool": "food_travel"},
]

FOOD_TRAVEL_CATEGORIES = [
    "Meals",
    "Chai & snacks",
    "Metro & bus",
    "Auto & cab",
    "Groceries",
    "Other food & travel",
]

GENERAL_CATEGORIES = [
    "Shopping",
    "Subscriptions",
    "Social & dining",
    "Utilities & mobile",
    "Health & personal",
    "Emergency & other",
]

INCOME_SOURCES = [
    "Reimbursement",
    "Bonus",
    "Cashback",
    "Gift",
    "Freelance",
    "Other income",
]


def get_access_passcode() -> str:
    return os.getenv("TRACKER_ACCESS_PASSCODE", "").strip()


def is_lock_enabled() -> bool:
    return bool(get_access_passcode())


def get_session_secret() -> bytes:
    explicit = os.getenv("TRACKER_SESSION_SECRET", "").strip()
    if explicit:
        return explicit.encode("utf-8")
    passcode = get_access_passcode()
    return hashlib.sha256(f"salary-ledger-fallback:{passcode}".encode("utf-8")).digest()


def now_ist() -> datetime:
    """Return timezone-aware current datetime in Asia/Kolkata (IST)."""
    return datetime.now(IST)


def today_ist() -> date:
    """Return current calendar date in Asia/Kolkata (IST)."""
    return now_ist().date()
