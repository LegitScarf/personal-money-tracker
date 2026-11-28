from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

PoolType = Literal["food_travel", "general"]
ThemeType = Literal["dusk", "almanac"]
CycleStatus = Literal["active", "closed"]
DayStatus = Literal["past", "today", "future"]


class QuickPreset(BaseModel):
    label: str = Field(min_length=1, max_length=32)
    amount_paise: int = Field(gt=0, le=10_000_000)
    category: str = Field(min_length=1, max_length=48)
    pool: PoolType = "food_travel"


class SettingsRead(BaseModel):
    net_pool_paise: int
    food_travel_budget_paise: int
    general_budget_paise: int
    use_fixed_30_days: bool
    daily_cap_paise: int | None
    default_theme: ThemeType
    quick_presets: list[QuickPreset]
    food_travel_categories: list[str]
    general_categories: list[str]


class SettingsUpdate(BaseModel):
    net_pool_paise: int | None = Field(default=None, gt=0, le=100_000_000)
    food_travel_budget_paise: int | None = Field(default=None, gt=0, le=100_000_000)
    use_fixed_30_days: bool | None = None
    daily_cap_paise: int | None = Field(default=None, gt=0, le=100_000_000)
    clear_daily_cap: bool = False
    default_theme: ThemeType | None = None
    quick_presets: list[QuickPreset] | None = None
    apply_to_active_cycle: bool = True


class TransactionCreate(BaseModel):
    pool: PoolType = "food_travel"
    category: str = Field(min_length=1, max_length=48)
    amount_paise: int = Field(gt=0, le=100_000_000)
    spent_date: date | None = None
    note: str = Field(default="", max_length=200)
    cycle_id: int | None = None
    assign_to_next_cycle: bool = False


class TransactionUpdate(BaseModel):
    pool: PoolType | None = None
    category: str | None = Field(default=None, min_length=1, max_length=48)
    amount_paise: int | None = Field(default=None, gt=0, le=100_000_000)
    spent_date: date | None = None
    note: str | None = Field(default=None, max_length=200)
    cycle_id: int | None = None


class TransactionRead(BaseModel):
    id: int
    cycle_id: int
    month_key: str
    pool: PoolType
    category: str
    amount_paise: int
    spent_date: date
    note: str
    is_sample: bool
    created_at: datetime


class DailyPoint(BaseModel):
    day_index: int
    date: date
    raw_allowance_paise: int
    effective_allowance_paise: int
    spent_paise: int
    remaining_today_paise: int
    cumulative_spent_paise: int
    remaining_days: int
    status: DayStatus
    is_over_allowance: bool


class CategoryBreakdownItem(BaseModel):
    category: str
    pool: PoolType
    amount_paise: int
    count: int
    share_bps: int


class CycleSummary(BaseModel):
    id: int
    month_key: str
    label: str
    start_date: date
    end_date: date
    calendar_days: int
    nominal_days: int
    status: CycleStatus
    is_sample: bool
    net_pool_paise: int
    food_travel_budget_paise: int
    general_budget_paise: int
    daily_cap_paise: int | None
    base_daily_allowance_paise: int
    food_travel_spent_paise: int
    food_travel_remaining_paise: int
    food_travel_overrun_paise: int
    food_travel_saved_paise: int
    general_spent_paise: int
    general_remaining_paise: int
    general_effective_remaining_paise: int
    total_spent_paise: int
    net_saved_paise: int
    savings_rate_bps: int
    transaction_count: int


class TodayPulse(BaseModel):
    reference_date: date
    day_index: int
    remaining_days_including_today: int
    days_after_today: int
    is_near_cycle_end: bool
    next_month_key: str
    raw_allowance_paise: int
    effective_allowance_paise: int
    locked_surplus_daily_paise: int
    spent_today_paise: int
    general_spent_today_paise: int
    remaining_today_paise: int
    tomorrow_allowance_paise: int
    tomorrow_delta_paise: int
    is_over_today_allowance: bool
    is_pool_exhausted: bool


class DashboardResponse(BaseModel):
    today_ist: date
    cycle: CycleSummary
    today: TodayPulse
    daily_strip: list[DailyPoint]
    category_breakdown: list[CategoryBreakdownItem]
    recent_transactions: list[TransactionRead]
    available_cycles: list[CycleSummary]


class HistoryResponse(BaseModel):
    cycles: list[CycleSummary]
    all_time_net_pool_paise: int
    all_time_spent_paise: int
    all_time_saved_paise: int
    all_time_food_travel_saved_paise: int
    average_monthly_saved_paise: int
    has_sample_data: bool


class BackupPayload(BaseModel):
    version: int = 1
    exported_at: datetime
    settings: SettingsRead
    cycles: list[dict]
