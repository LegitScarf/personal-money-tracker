from __future__ import annotations

import calendar
import json
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..config import (
    DEFAULT_BUDGET_MODE,
    DEFAULT_QUICK_PRESETS,
    FOOD_TRAVEL_CATEGORIES,
    GENERAL_CATEGORIES,
    INCOME_SOURCES,
    today_ist,
)
from ..models import AdditionalIncome, BudgetCycle, LoanRecord, Transaction, UserSettings
from ..schemas import AdditionalIncomeRead, LoanRead, QuickPreset, SettingsRead, TransactionRead

MONTH_NAMES = [
    "",
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
]


def normalize_person_name(raw_name: str) -> tuple[str, str]:
    cleaned = " ".join(raw_name.strip().split())
    return cleaned, cleaned.casefold()


def parse_month_key(month_key: str) -> tuple[int, int]:
    parts = month_key.strip().split("-")
    if len(parts) != 2:
        raise ValueError(f"Invalid month_key: {month_key}")
    year, month = int(parts[0]), int(parts[1])
    if month < 1 or month > 12 or year < 2000 or year > 2100:
        raise ValueError(f"Month out of bounds: {month_key}")
    return year, month


def month_bounds(year: int, month: int) -> tuple[date, date, int]:
    _, last_day = calendar.monthrange(year, month)
    return date(year, month, 1), date(year, month, last_day), last_day


def format_month_key(d: date) -> str:
    return f"{d.year:04d}-{d.month:02d}"


def get_or_create_settings(db: Session) -> UserSettings:
    settings = db.get(UserSettings, 1)
    if settings is None:
        settings = UserSettings(id=1)
        db.add(settings)
        db.commit()
        db.refresh(settings)
    return settings


def serialize_settings(settings: UserSettings) -> SettingsRead:
    try:
        raw_presets = json.loads(settings.quick_presets_json)
        presets = [QuickPreset(**p) for p in raw_presets]
    except Exception:
        presets = [QuickPreset(**p) for p in DEFAULT_QUICK_PRESETS]

    general_budget = max(0, settings.net_pool_paise - settings.food_travel_budget_paise)
    return SettingsRead(
        net_pool_paise=settings.net_pool_paise,
        food_travel_budget_paise=settings.food_travel_budget_paise,
        general_budget_paise=general_budget,
        use_fixed_30_days=settings.use_fixed_30_days,
        budget_mode=getattr(settings, "budget_mode", DEFAULT_BUDGET_MODE),  # type: ignore[arg-type]
        daily_cap_paise=settings.daily_cap_paise,
        default_theme=settings.default_theme,  # type: ignore[arg-type]
        quick_presets=presets,
        food_travel_categories=FOOD_TRAVEL_CATEGORIES,
        general_categories=GENERAL_CATEGORIES,
        income_sources=INCOME_SOURCES,
    )


def get_or_create_cycle_for_month(
    db: Session,
    month_key: str,
    settings: UserSettings | None = None,
    is_sample: bool = False,
) -> BudgetCycle:
    stmt = (
        select(BudgetCycle)
        .options(
            selectinload(BudgetCycle.transactions),
            selectinload(BudgetCycle.incomes),
        )
        .where(BudgetCycle.month_key == month_key)
    )
    cycle = db.scalars(stmt).first()
    if cycle is not None:
        return cycle

    if settings is None:
        settings = get_or_create_settings(db)

    year, month = parse_month_key(month_key)
    start_dt, end_dt, cal_days = month_bounds(year, month)
    nominal_days = 30 if settings.use_fixed_30_days else cal_days

    today_key = format_month_key(today_ist())
    status = "closed" if month_key < today_key else "active"

    cycle = BudgetCycle(
        month_key=month_key,
        label=f"{MONTH_NAMES[month]} {year}",
        start_date=start_dt,
        end_date=end_dt,
        nominal_days=nominal_days,
        net_pool_paise=settings.net_pool_paise,
        food_travel_budget_paise=settings.food_travel_budget_paise,
        budget_mode=getattr(settings, "budget_mode", DEFAULT_BUDGET_MODE),
        daily_cap_paise=settings.daily_cap_paise,
        status=status,
        is_sample=is_sample,
    )
    db.add(cycle)
    db.commit()
    return db.scalars(stmt).one()


def ensure_current_cycle(db: Session) -> BudgetCycle:
    settings = get_or_create_settings(db)
    current_key = format_month_key(today_ist())

    # Auto-close strictly older active cycles that have passed end_date
    older_active = db.scalars(
        select(BudgetCycle).where(
            BudgetCycle.month_key < current_key,
            BudgetCycle.status == "active",
        )
    ).all()
    for old_c in older_active:
        old_c.status = "closed"
    if older_active:
        db.commit()

    # If an active cycle already exists for the current or upcoming salary month (e.g. 2026-12
    # opened on Nov 30 after salary credit), return it without recreating a deleted closing cycle.
    existing_active = db.scalars(
        select(BudgetCycle)
        .options(
            selectinload(BudgetCycle.transactions),
            selectinload(BudgetCycle.incomes),
        )
        .where(
            BudgetCycle.month_key >= current_key,
            BudgetCycle.status == "active",
        )
        .order_by(BudgetCycle.month_key.desc())
    ).first()
    if existing_active is not None:
        return existing_active

    return get_or_create_cycle_for_month(db, current_key, settings=settings)


def serialize_transaction(txn: Transaction, month_key: str | None = None) -> TransactionRead:
    resolved_key = month_key or (txn.cycle.month_key if txn.cycle else format_month_key(txn.spent_date))
    return TransactionRead(
        id=txn.id,
        cycle_id=txn.cycle_id,
        month_key=resolved_key,
        pool=txn.pool,  # type: ignore[arg-type]
        category=txn.category,
        amount_paise=txn.amount_paise,
        spent_date=txn.spent_date,
        note=txn.note,
        is_sample=txn.is_sample,
        created_at=txn.created_at,
    )


def serialize_income(inc: AdditionalIncome, month_key: str | None = None) -> AdditionalIncomeRead:
    resolved_key = month_key or (inc.cycle.month_key if inc.cycle else format_month_key(inc.received_date))
    return AdditionalIncomeRead(
        id=inc.id,
        cycle_id=inc.cycle_id,
        month_key=resolved_key,
        pool=inc.pool,  # type: ignore[arg-type]
        source=inc.source,
        amount_paise=inc.amount_paise,
        received_date=inc.received_date,
        note=inc.note,
        created_at=inc.created_at,
    )


def serialize_loan(loan: LoanRecord) -> LoanRead:
    outstanding = max(0, loan.principal_paise - loan.repaid_paise)
    return LoanRead(
        id=loan.id,
        person_name=loan.person_name,
        person_key=loan.person_key,
        principal_paise=loan.principal_paise,
        repaid_paise=loan.repaid_paise,
        outstanding_paise=outstanding,
        status=loan.status,  # type: ignore[arg-type]
        lent_date=loan.lent_date,
        settled_date=loan.settled_date,
        note=loan.note,
        created_at=loan.created_at,
    )


def seed_sample_multi_month_data(db: Session) -> int:
    settings = get_or_create_settings(db)
    today = today_ist()

    def shift_month(year: int, month: int, delta: int) -> tuple[int, int]:
        total = (year * 12 + (month - 1)) + delta
        return total // 12, (total % 12) + 1

    created_count = 0
    m2_y, m2_m = shift_month(today.year, today.month, -2)
    m1_y, m1_m = shift_month(today.year, today.month, -1)

    plans = [
        (
            f"{m2_y:04d}-{m2_m:02d}",
            [
                (1, "food_travel", "Meals", 9500, "Darshini breakfast & lunch"),
                (2, "food_travel", "Metro & bus", 6000, "Namma Metro smartcard top-up"),
                (4, "food_travel", "Meals", 12000, "Thali & filter coffee"),
                (6, "general", "Utilities & mobile", 69900, "Broadband & mobile recharge"),
                (9, "food_travel", "Groceries", 34000, "Eggs, fruits & oats"),
                (12, "food_travel", "Auto & cab", 18000, "Rainy evening auto from Indiranagar"),
                (15, "food_travel", "Meals", 42000, "Weekday office lunches"),
                (18, "general", "Subscriptions", 19900, "Music & cloud storage"),
                (21, "food_travel", "Chai & snacks", 16500, "Evening chai & samosa runs"),
                (24, "food_travel", "Meals", 55000, "Week 4 meals & groceries"),
                (26, "general", "Social & dining", 145000, "Weekend dinner with teammates"),
                (28, "food_travel", "Metro & bus", 31000, "Commute & metro"),
            ],
        ),
        (
            f"{m1_y:04d}-{m1_m:02d}",
            [
                (1, "food_travel", "Meals", 8000, "Idli vada & coffee"),
                (3, "food_travel", "Groceries", 45000, "Weekly staples"),
                (5, "general", "Utilities & mobile", 69900, "Mobile & fiber share"),
                (8, "food_travel", "Metro & bus", 38000, "Metro commute"),
                (11, "food_travel", "Meals", 64000, "Office canteen meals"),
                (14, "general", "Shopping", 189900, "Running shoes on sale"),
                (17, "food_travel", "Auto & cab", 29000, "Late auto after deployment"),
                (20, "food_travel", "Meals", 52000, "Mess & tiffin"),
                (23, "food_travel", "Chai & snacks", 19000, "Filter coffee & snacks"),
                (27, "general", "Health & personal", 55000, "Pharmacy & toiletries"),
                (28, "food_travel", "Meals", 28000, "End-of-month meals"),
            ],
        ),
        (
            format_month_key(today),
            [
                (1, "food_travel", "Meals", 2500, "Morning darshini coffee & idli"),
                (2, "food_travel", "Metro & bus", 4500, "Metro round-trip"),
                (3, "food_travel", "Meals", 11000, "Lunch & dinner"),
                (5, "general", "Utilities & mobile", 49900, "Mobile plan"),
                (7, "food_travel", "Groceries", 26000, "Fruits, curd & bread"),
                (10, "food_travel", "Auto & cab", 14000, "Auto to metro station"),
                (14, "food_travel", "Meals", 39000, "Mid-month canteen meals"),
                (18, "general", "Subscriptions", 14900, "Cloud backup"),
                (21, "food_travel", "Chai & snacks", 12500, "Chai breaks"),
                (min(today.day, 25), "food_travel", "Meals", 32000, "Weekday meals"),
            ],
        ),
    ]

    for month_key, rows in plans:
        cycle = get_or_create_cycle_for_month(db, month_key, settings=settings, is_sample=False)
        existing_sample = db.scalars(
            select(Transaction).where(
                Transaction.cycle_id == cycle.id,
                Transaction.is_sample.is_(True),
            )
        ).first()
        if existing_sample is not None:
            continue

        year, month = parse_month_key(month_key)
        _, _, cal_days = month_bounds(year, month)
        for day_num, pool, cat, paise, note in rows:
            clamped_day = min(day_num, cal_days)
            tx_date = date(year, month, clamped_day)
            if month_key == format_month_key(today) and tx_date > today:
                continue
            db.add(
                Transaction(
                    cycle_id=cycle.id,
                    pool=pool,
                    category=cat,
                    amount_paise=paise,
                    spent_date=tx_date,
                    note=note,
                    is_sample=True,
                )
            )
            created_count += 1

    db.commit()
    return created_count
