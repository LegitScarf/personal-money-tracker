from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta

from ..models import BudgetCycle, Transaction
from ..schemas import CategoryBreakdownItem, CycleSummary, DailyPoint, TodayPulse


@dataclass(frozen=True)
class TxnLite:
    pool: str
    category: str
    amount_paise: int
    spent_date: date


def round_div_half_up(numerator: int, denominator: int) -> int:
    """Exact integer division rounded half-up without floating-point arithmetic."""
    if denominator <= 0:
        raise ValueError("denominator must be positive")
    if numerator <= 0:
        return 0
    return (numerator * 2 + denominator) // (2 * denominator)


def next_month_key_for(d: date) -> str:
    if d.month == 12:
        return f"{d.year + 1:04d}-01"
    return f"{d.year:04d}-{d.month + 1:02d}"


def calculate_day_allowance_paise(
    budget_paise: int,
    spent_before_paise: int,
    day_index: int,
    nominal_days: int,
    daily_cap_paise: int | None = None,
) -> tuple[int, int, int, int]:
    """
    Compute (raw_allowance_paise, effective_allowance_paise, locked_surplus_paise, remaining_days).

    Formula:
        remaining_days = max(1, nominal_days - day_index + 1)
        raw_allowance = max(0, round_half_up(budget_paise - spent_before_paise, remaining_days))
    """
    remaining_days = max(1, nominal_days - day_index + 1)
    remaining_budget = budget_paise - spent_before_paise
    raw_allowance = round_div_half_up(remaining_budget, remaining_days) if remaining_budget > 0 else 0

    if daily_cap_paise is not None and daily_cap_paise > 0 and raw_allowance > daily_cap_paise:
        effective_allowance = daily_cap_paise
        locked_surplus = raw_allowance - daily_cap_paise
    else:
        effective_allowance = raw_allowance
        locked_surplus = 0

    return raw_allowance, effective_allowance, locked_surplus, remaining_days


def build_cycle_summary(cycle: BudgetCycle, transactions: list[Transaction]) -> CycleSummary:
    calendar_days = (cycle.end_date - cycle.start_date).days + 1
    general_budget_paise = max(0, cycle.net_pool_paise - cycle.food_travel_budget_paise)
    base_daily_allowance_paise = round_div_half_up(
        cycle.food_travel_budget_paise, max(1, cycle.nominal_days)
    )

    food_travel_spent = sum(t.amount_paise for t in transactions if t.pool == "food_travel")
    general_spent = sum(t.amount_paise for t in transactions if t.pool == "general")
    total_spent = food_travel_spent + general_spent

    food_travel_remaining = max(0, cycle.food_travel_budget_paise - food_travel_spent)
    food_travel_overrun = max(0, food_travel_spent - cycle.food_travel_budget_paise)
    food_travel_saved = food_travel_remaining

    general_remaining = max(0, general_budget_paise - general_spent)
    # Pool overrun spillover (Risk 3 mitigation): any Food & Travel overrun reduces effective General capacity
    general_effective_remaining = general_budget_paise - general_spent - food_travel_overrun

    net_saved = cycle.net_pool_paise - total_spent
    if cycle.net_pool_paise > 0:
        savings_rate_bps = int(round((net_saved * 10_000) / cycle.net_pool_paise))
    else:
        savings_rate_bps = 0

    return CycleSummary(
        id=cycle.id,
        month_key=cycle.month_key,
        label=cycle.label,
        start_date=cycle.start_date,
        end_date=cycle.end_date,
        calendar_days=calendar_days,
        nominal_days=cycle.nominal_days,
        status=cycle.status,  # type: ignore[arg-type]
        is_sample=cycle.is_sample,
        net_pool_paise=cycle.net_pool_paise,
        food_travel_budget_paise=cycle.food_travel_budget_paise,
        general_budget_paise=general_budget_paise,
        daily_cap_paise=cycle.daily_cap_paise,
        base_daily_allowance_paise=base_daily_allowance_paise,
        food_travel_spent_paise=food_travel_spent,
        food_travel_remaining_paise=food_travel_remaining,
        food_travel_overrun_paise=food_travel_overrun,
        food_travel_saved_paise=food_travel_saved,
        general_spent_paise=general_spent,
        general_remaining_paise=general_remaining,
        general_effective_remaining_paise=general_effective_remaining,
        total_spent_paise=total_spent,
        net_saved_paise=net_saved,
        savings_rate_bps=savings_rate_bps,
        transaction_count=len(transactions),
    )


def build_daily_strip_and_today(
    cycle: BudgetCycle,
    transactions: list[Transaction],
    current_ist_date: date,
) -> tuple[list[DailyPoint], TodayPulse]:
    calendar_days = (cycle.end_date - cycle.start_date).days + 1

    # Clamp reference date within cycle bounds when inspecting past or future cycles
    if current_ist_date < cycle.start_date:
        reference_date = cycle.start_date
    elif current_ist_date > cycle.end_date:
        reference_date = cycle.end_date
    else:
        reference_date = current_ist_date

    ft_by_date: dict[date, int] = defaultdict(int)
    gen_by_date: dict[date, int] = defaultdict(int)
    pre_cycle_ft_spent = 0
    post_cycle_ft_spent = 0

    for t in transactions:
        if t.pool == "food_travel":
            if t.spent_date < cycle.start_date:
                # Early salary-day expenses assigned to this cycle reduce starting budget cleanly
                pre_cycle_ft_spent += t.amount_paise
            elif t.spent_date > cycle.end_date:
                post_cycle_ft_spent += t.amount_paise
            else:
                ft_by_date[t.spent_date] += t.amount_paise
        else:
            gen_by_date[t.spent_date] += t.amount_paise

    daily_points: list[DailyPoint] = []
    running_spent = pre_cycle_ft_spent

    ref_raw_allowance = 0
    ref_effective_allowance = 0
    ref_locked_surplus = 0
    ref_remaining_days = 1
    ref_spent_today = 0
    ref_day_index = 1

    for offset in range(calendar_days):
        day_date = cycle.start_date + timedelta(days=offset)
        day_index = offset + 1
        spent_today = ft_by_date.get(day_date, 0)
        if day_date == cycle.end_date:
            spent_today += post_cycle_ft_spent

        raw_allow, eff_allow, locked_surplus, rem_days = calculate_day_allowance_paise(
            budget_paise=cycle.food_travel_budget_paise,
            spent_before_paise=running_spent,
            day_index=day_index,
            nominal_days=cycle.nominal_days,
            daily_cap_paise=cycle.daily_cap_paise,
        )

        if day_date < current_ist_date:
            status = "past"
        elif day_date == current_ist_date:
            status = "today"
        else:
            status = "future"

        cumulative_after = running_spent + spent_today
        remaining_today = eff_allow - spent_today

        daily_points.append(
            DailyPoint(
                day_index=day_index,
                date=day_date,
                raw_allowance_paise=raw_allow,
                effective_allowance_paise=eff_allow,
                spent_paise=spent_today,
                remaining_today_paise=remaining_today,
                cumulative_spent_paise=cumulative_after,
                remaining_days=rem_days,
                status=status,  # type: ignore[arg-type]
                is_over_allowance=spent_today > eff_allow,
            )
        )

        if day_date == reference_date:
            ref_raw_allowance = raw_allow
            ref_effective_allowance = eff_allow
            ref_locked_surplus = locked_surplus
            ref_remaining_days = rem_days
            ref_spent_today = spent_today
            ref_day_index = day_index

        running_spent = cumulative_after

    # Compute tomorrow's projected allowance after today's recorded spending
    spent_through_ref = pre_cycle_ft_spent + sum(
        amt for dt, amt in ft_by_date.items() if dt <= reference_date
    )
    days_after_today = max(0, calendar_days - ref_day_index)

    if days_after_today > 0:
        _, tomorrow_eff, _, _ = calculate_day_allowance_paise(
            budget_paise=cycle.food_travel_budget_paise,
            spent_before_paise=spent_through_ref,
            day_index=ref_day_index + 1,
            nominal_days=cycle.nominal_days,
            daily_cap_paise=cycle.daily_cap_paise,
        )
    else:
        # On final day of cycle, remaining unspent balance settles to Food & Travel savings
        tomorrow_eff = max(0, cycle.food_travel_budget_paise - spent_through_ref)

    is_near_cycle_end = (cycle.end_date - reference_date).days <= 2 and current_ist_date <= cycle.end_date

    today_pulse = TodayPulse(
        reference_date=reference_date,
        day_index=ref_day_index,
        remaining_days_including_today=ref_remaining_days,
        days_after_today=days_after_today,
        is_near_cycle_end=is_near_cycle_end,
        next_month_key=next_month_key_for(cycle.start_date),
        raw_allowance_paise=ref_raw_allowance,
        effective_allowance_paise=ref_effective_allowance,
        locked_surplus_daily_paise=ref_locked_surplus,
        spent_today_paise=ref_spent_today,
        general_spent_today_paise=gen_by_date.get(reference_date, 0),
        remaining_today_paise=ref_effective_allowance - ref_spent_today,
        tomorrow_allowance_paise=tomorrow_eff,
        tomorrow_delta_paise=tomorrow_eff - ref_effective_allowance,
        is_over_today_allowance=ref_spent_today > ref_effective_allowance,
        is_pool_exhausted=spent_through_ref >= cycle.food_travel_budget_paise,
    )

    return daily_points, today_pulse


def build_category_breakdown(transactions: list[Transaction]) -> list[CategoryBreakdownItem]:
    if not transactions:
        return []
    total_spent = sum(t.amount_paise for t in transactions)
    buckets: dict[tuple[str, str], tuple[int, int]] = {}
    for t in transactions:
        key = (t.pool, t.category)
        prev_amt, prev_cnt = buckets.get(key, (0, 0))
        buckets[key] = (prev_amt + t.amount_paise, prev_cnt + 1)

    items: list[CategoryBreakdownItem] = []
    for (pool, category), (amt, cnt) in buckets.items():
        share_bps = int(round((amt * 10_000) / total_spent)) if total_spent > 0 else 0
        items.append(
            CategoryBreakdownItem(
                category=category,
                pool=pool,  # type: ignore[arg-type]
                amount_paise=amt,
                count=cnt,
                share_bps=share_bps,
            )
        )

    items.sort(key=lambda x: x.amount_paise, reverse=True)
    return items
