from __future__ import annotations

import os
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent
FRONTEND_DIST_DIR = REPO_ROOT / "frontend" / "dist"

DEFAULT_DB_PATH = BACKEND_DIR / "tracker.db"
DATABASE_URL = os.getenv("TRACKER_DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH.as_posix()}")

DEFAULT_NET_POOL_PAISE = 1_000_000       # INR 10,000.00
DEFAULT_FOOD_TRAVEL_PAISE = 300_000      # INR 3,000.00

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


def now_ist() -> datetime:
    """Return timezone-aware current datetime in Asia/Kolkata (IST)."""
    return datetime.now(IST)


def today_ist() -> date:
    """Return current calendar date in Asia/Kolkata (IST)."""
    return now_ist().date()
