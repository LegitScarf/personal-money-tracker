from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

PoolType = Literal["food_travel", "general"]
ThemeType = Literal["dusk", "almanac"]
CycleStatus = Literal["active", "closed"]
DayStatus = Literal["past", "today", "future"]
LoanStatus = Literal["open", "settled"]
BudgetMode = Literal["monthly_rolling", "weekly_carry_forward"]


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
    budget_mode: BudgetMode
    daily_cap_paise: int | None
    default_theme: ThemeType
    quick_presets: list[QuickPreset]
    food_travel_categories: list[str]
    general_categories: list[str]
    income_sources: list[str]


class SettingsUpdate(BaseModel):
    net_pool_paise: int | None = Field(default=None, gt=0, le=100_000_000)
    food_travel_budget_paise: int | None = Field(default=None, gt=0, le=100_000_000)
    use_fixed_30_days: bool | None = None
    budget_mode: BudgetMode | None = None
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


class AdditionalIncomeCreate(BaseModel):
    pool: PoolType = "food_travel"
    source: str = Field(min_length=1, max_length=48)
    amount_paise: int = Field(gt=0, le=100_000_000)
    received_date: date | None = None
    note: str = Field(default="", max_length=200)
    cycle_id: int | None = None
    assign_to_next_cycle: bool = False


class AdditionalIncomeUpdate(BaseModel):
    pool: PoolType | None = None
    source: str | None = Field(default=None, min_length=1, max_length=48)
    amount_paise: int | None = Field(default=None, gt=0, le=100_000_000)
    received_date: date | None = None
    note: str | None = Field(default=None, max_length=200)
    cycle_id: int | None = None


class AdditionalIncomeRead(BaseModel):
    id: int
    cycle_id: int
    month_key: str
    pool: PoolType
    source: str
    amount_paise: int
    received_date: date
    note: str
    created_at: datetime


class LoanCreate(BaseModel):
    person_name: str = Field(min_length=1, max_length=64)
    principal_paise: int = Field(gt=0, le=100_000_000)
    lent_date: date | None = None
    note: str = Field(default="", max_length=200)


class LoanUpdate(BaseModel):
    person_name: str | None = Field(default=None, min_length=1, max_length=64)
    principal_paise: int | None = Field(default=None, gt=0, le=100_000_000)
    repaid_paise: int | None = Field(default=None, ge=0, le=100_000_000)
    lent_date: date | None = None
    note: str | None = Field(default=None, max_length=200)
    status: LoanStatus | None = None


class LoanRepayRequest(BaseModel):
    amount_paise: int | None = Field(default=None, gt=0, le=100_000_000)
    settle_in_full: bool = False
    settled_date: date | None = None


class LoanRead(BaseModel):
    id: int
    person_name: str
    person_key: str
    principal_paise: int
    repaid_paise: int
    outstanding_paise: int
    status: LoanStatus
    lent_date: date
    settled_date: date | None
    note: str
    created_at: datetime


class PersonDebtSummary(BaseModel):
    person_key: str
    person_name: str
    open_count: int
    total_principal_paise: int
    total_repaid_paise: int
    outstanding_paise: int
    last_lent_date: date
    items: list[LoanRead]


class LendingOverviewResponse(BaseModel):
    total_outstanding_paise: int
    open_people_count: int
    open_loans_count: int
    total_collected_paise: int
    total_principal_lent_paise: int
    people: list[PersonDebtSummary]
    settled_loans: list[LoanRead]
    known_people: list[str]


class DailyPoint(BaseModel):
    day_index: int
    date: date
    week_index: int | None = None
    week_day_index: int | None = None
    week_total_days: int | None = None
    base_daily_paise: int = 0
    carry_in_paise: int = 0
    carry_out_paise: int = 0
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
    budget_mode: BudgetMode
    weekly_food_travel_budget_paise: int
    status: CycleStatus
    is_sample: bool
    base_net_pool_paise: int
    base_food_travel_budget_paise: int
    base_general_budget_paise: int
    food_travel_income_paise: int
    general_income_paise: int
    total_additional_income_paise: int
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
    income_count: int


class TodayPulse(BaseModel):
    reference_date: date
    day_index: int
    week_index: int | None = None
    week_day_index: int | None = None
    week_total_days: int | None = None
    week_budget_paise: int | None = None
    week_spent_paise: int | None = None
    week_remaining_paise: int | None = None
    base_daily_paise: int = 0
    carry_in_paise: int = 0
    next_day_base_paise: int = 0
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
    recent_incomes: list[AdditionalIncomeRead]
    open_loans_paise: int
    open_loans_people_count: int
    available_cycles: list[CycleSummary]


class HistoryResponse(BaseModel):
    cycles: list[CycleSummary]
    all_time_net_pool_paise: int
    all_time_additional_income_paise: int
    all_time_spent_paise: int
    all_time_saved_paise: int
    all_time_food_travel_saved_paise: int
    average_monthly_saved_paise: int
    has_sample_data: bool


class BackupPayload(BaseModel):
    version: int = 2
    exported_at: datetime
    settings: SettingsRead
    cycles: list[dict]
    loans: list[dict] = Field(default_factory=list)
