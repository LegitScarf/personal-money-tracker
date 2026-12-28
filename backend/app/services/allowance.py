from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta

from ..config import DEFAULT_BUDGET_MODE, WEEKS_PER_MONTH
from ..models import AdditionalIncome, BudgetCycle, Transaction
from ..schemas import CategoryBreakdownItem, CycleSummary, DailyPoint, TodayPulse


def distribute_paise_exact(total_paise: int, buckets: int) -> list[int]:
    """Split total_paise across `buckets` so sum(result) == total_paise exactly."""
    if buckets <= 0:
        raise ValueError("buckets must be positive")
    if total_paise <= 0:
        return [0] * buckets
    floor = total_paise // buckets
    rem = total_paise % buckets
    return [floor + (1 if i < rem else 0) for i in range(buckets)]


def partition_month_into_4_weeks(calendar_days: int) -> list[int]:
    """
    Balanced 4-bucket partition of a calendar month (Decision 1B).
    - 31 days -> [8, 8, 8, 7]
    - 30 days -> [8, 8, 7, 7]
    - 29 days -> [8, 7, 7, 7]
    - 28 days -> [7, 7, 7, 7]
    """
    base = calendar_days // WEEKS_PER_MONTH
    rem = calendar_days % WEEKS_PER_MONTH
    return [base + (1 if i < rem else 0) for i in range(WEEKS_PER_MONTH)]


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


def build_cycle_summary(
    cycle: BudgetCycle,
    transactions: list[Transaction],
    incomes: list[AdditionalIncome] | None = None,
) -> CycleSummary:
    income_list = incomes if incomes is not None else list(getattr(cycle, "incomes", []) or [])
    calendar_days = (cycle.end_date - cycle.start_date).days + 1

    base_net_pool = cycle.net_pool_paise
    base_ft_budget = cycle.food_travel_budget_paise
    base_general_budget = max(0, base_net_pool - base_ft_budget)

    ft_income = sum(i.amount_paise for i in income_list if i.pool == "food_travel")
    gen_income = sum(i.amount_paise for i in income_list if i.pool == "general")
    total_add_income = ft_income + gen_income

    effective_net_pool = base_net_pool + total_add_income
    effective_ft_budget = base_ft_budget + ft_income
    effective_gen_budget = base_general_budget + gen_income

    budget_mode = getattr(cycle, "budget_mode", None) or DEFAULT_BUDGET_MODE
    weekly_ft_budget = round_div_half_up(base_ft_budget, WEEKS_PER_MONTH)
    if budget_mode == "weekly_carry_forward":
        week_lengths = partition_month_into_4_weeks(calendar_days)
        base_daily_allowance_paise = round_div_half_up(weekly_ft_budget, max(1, week_lengths[0]))
    else:
        base_daily_allowance_paise = round_div_half_up(
            base_ft_budget, max(1, cycle.nominal_days)
        )

    food_travel_spent = sum(t.amount_paise for t in transactions if t.pool == "food_travel")
    general_spent = sum(t.amount_paise for t in transactions if t.pool == "general")
    total_spent = food_travel_spent + general_spent

    food_travel_remaining = max(0, effective_ft_budget - food_travel_spent)
    food_travel_overrun = max(0, food_travel_spent - effective_ft_budget)
    food_travel_saved = food_travel_remaining

    general_remaining = max(0, effective_gen_budget - general_spent)
    # Pool overrun spillover: any Food & Travel overrun beyond effective FT budget reduces General capacity
    general_effective_remaining = effective_gen_budget - general_spent - food_travel_overrun

    net_saved = effective_net_pool - total_spent
    if effective_net_pool > 0:
        savings_rate_bps = int(round((net_saved * 10_000) / effective_net_pool))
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
        budget_mode=budget_mode,  # type: ignore[arg-type]
        weekly_food_travel_budget_paise=weekly_ft_budget,
        status=cycle.status,  # type: ignore[arg-type]
        is_sample=cycle.is_sample,
        base_net_pool_paise=base_net_pool,
        base_food_travel_budget_paise=base_ft_budget,
        base_general_budget_paise=base_general_budget,
        food_travel_income_paise=ft_income,
        general_income_paise=gen_income,
        total_additional_income_paise=total_add_income,
        net_pool_paise=effective_net_pool,
        food_travel_budget_paise=effective_ft_budget,
        general_budget_paise=effective_gen_budget,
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
        income_count=len(income_list),
    )


def _build_weekly_carry_forward_strip_and_today(
    cycle: BudgetCycle,
    calendar_days: int,
    reference_date: date,
    current_ist_date: date,
    ft_by_date: dict[date, int],
    gen_by_date: dict[date, int],
    pre_cycle_ft_spent: int,
    post_cycle_ft_spent: int,
    ft_income_by_date: dict[date, int],
    pre_cycle_ft_income: int,
    post_cycle_ft_income: int,
) -> tuple[list[DailyPoint], TodayPulse]:
    week_lengths = partition_month_into_4_weeks(calendar_days)
    week_base_budgets = distribute_paise_exact(cycle.food_travel_budget_paise, WEEKS_PER_MONTH)

    # Build per-day schedule metadata: (week_index 1..4, week_day_index 1..L_w, week_len, base_daily)
    day_schedule: list[tuple[int, int, int, int]] = []
    for w_idx, (w_len, w_budget) in enumerate(zip(week_lengths, week_base_budgets), start=1):
        daily_bases = distribute_paise_exact(w_budget, w_len)
        for d_in_w, base_paise in enumerate(daily_bases, start=1):
            day_schedule.append((w_idx, d_in_w, w_len, base_paise))

    # Aggregate weekly spent & weekly additional income for TodayPulse summary
    week_spent_totals: dict[int, int] = defaultdict(int)
    week_income_totals: dict[int, int] = defaultdict(int)
    for offset in range(calendar_days):
        day_date = cycle.start_date + timedelta(days=offset)
        w_idx = day_schedule[offset][0]
        spent_d = ft_by_date.get(day_date, 0)
        inc_d = ft_income_by_date.get(day_date, 0)
        if offset == 0:
            spent_d += pre_cycle_ft_spent
            inc_d += pre_cycle_ft_income
        if offset == calendar_days - 1:
            spent_d += post_cycle_ft_spent
            inc_d += post_cycle_ft_income
        week_spent_totals[w_idx] += spent_d
        week_income_totals[w_idx] += inc_d

    daily_points: list[DailyPoint] = []
    running_spent = pre_cycle_ft_spent
    running_ft_income = pre_cycle_ft_income
    carry = pre_cycle_ft_income - pre_cycle_ft_spent

    ref_idx = 0
    ref_raw_allowance = 0
    ref_effective_allowance = 0
    ref_locked_surplus = 0
    ref_remaining_days = 1
    ref_spent_today = 0
    ref_remaining_today = 0
    ref_day_index = 1
    ref_budget_today = cycle.food_travel_budget_paise
    ref_week_index = 1
    ref_week_day_index = 1
    ref_week_total_days = week_lengths[0]
    ref_base_daily = day_schedule[0][3]
    ref_carry_in = 0

    for offset in range(calendar_days):
        day_date = cycle.start_date + timedelta(days=offset)
        day_index = offset + 1
        w_idx, w_day_idx, w_len, base_daily = day_schedule[offset]
        rem_days = max(1, calendar_days - day_index + 1)

        spent_today = ft_by_date.get(day_date, 0)
        income_today = ft_income_by_date.get(day_date, 0)
        if day_date == cycle.end_date:
            spent_today += post_cycle_ft_spent
            income_today += post_cycle_ft_income

        running_ft_income += income_today
        budget_on_day = cycle.food_travel_budget_paise + running_ft_income

        carry_in = carry
        raw_signed = base_daily + carry_in + income_today
        raw_allow = max(0, raw_signed)

        if (
            cycle.daily_cap_paise is not None
            and cycle.daily_cap_paise > 0
            and raw_allow > cycle.daily_cap_paise
        ):
            eff_allow = cycle.daily_cap_paise
            locked_surplus = raw_allow - cycle.daily_cap_paise
            remaining_today = eff_allow - spent_today
        else:
            eff_allow = raw_allow
            locked_surplus = 0
            remaining_today = raw_signed - spent_today

        carry_out = raw_signed - spent_today
        carry = carry_out

        if day_date < current_ist_date:
            status = "past"
        elif day_date == current_ist_date:
            status = "today"
        else:
            status = "future"

        cumulative_after = running_spent + spent_today

        daily_points.append(
            DailyPoint(
                day_index=day_index,
                date=day_date,
                week_index=w_idx,
                week_day_index=w_day_idx,
                week_total_days=w_len,
                base_daily_paise=base_daily,
                carry_in_paise=carry_in,
                carry_out_paise=carry_out,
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
            ref_idx = offset
            ref_raw_allowance = raw_allow
            ref_effective_allowance = eff_allow
            ref_locked_surplus = locked_surplus
            ref_remaining_days = rem_days
            ref_spent_today = spent_today
            ref_remaining_today = remaining_today
            ref_day_index = day_index
            ref_budget_today = budget_on_day
            ref_week_index = w_idx
            ref_week_day_index = w_day_idx
            ref_week_total_days = w_len
            ref_base_daily = base_daily
            ref_carry_in = carry_in

        running_spent = cumulative_after

    spent_through_ref = pre_cycle_ft_spent + sum(
        amt for dt, amt in ft_by_date.items() if dt <= reference_date
    )
    days_after_today = max(0, calendar_days - ref_day_index)

    if days_after_today > 0:
        tomorrow_point = daily_points[ref_idx + 1]
        tomorrow_eff = tomorrow_point.effective_allowance_paise
        next_day_base = tomorrow_point.base_daily_paise
    else:
        tomorrow_eff = max(0, ref_budget_today - spent_through_ref)
        next_day_base = 0

    ref_week_budget = week_base_budgets[ref_week_index - 1] + week_income_totals[ref_week_index]
    ref_week_spent = week_spent_totals[ref_week_index]
    ref_week_remaining = ref_week_budget - ref_week_spent

    is_near_cycle_end = (cycle.end_date - reference_date).days <= 2 and current_ist_date <= cycle.end_date

    today_pulse = TodayPulse(
        reference_date=reference_date,
        day_index=ref_day_index,
        week_index=ref_week_index,
        week_day_index=ref_week_day_index,
        week_total_days=ref_week_total_days,
        week_budget_paise=ref_week_budget,
        week_spent_paise=ref_week_spent,
        week_remaining_paise=ref_week_remaining,
        base_daily_paise=ref_base_daily,
        carry_in_paise=ref_carry_in,
        next_day_base_paise=next_day_base,
        remaining_days_including_today=ref_remaining_days,
        days_after_today=days_after_today,
        is_near_cycle_end=is_near_cycle_end,
        next_month_key=next_month_key_for(cycle.start_date),
        raw_allowance_paise=ref_raw_allowance,
        effective_allowance_paise=ref_effective_allowance,
        locked_surplus_daily_paise=ref_locked_surplus,
        spent_today_paise=ref_spent_today,
        general_spent_today_paise=gen_by_date.get(reference_date, 0),
        remaining_today_paise=ref_remaining_today,
        tomorrow_allowance_paise=tomorrow_eff,
        tomorrow_delta_paise=tomorrow_eff - ref_effective_allowance,
        is_over_today_allowance=ref_remaining_today < 0,
        is_pool_exhausted=spent_through_ref >= ref_budget_today,
    )

    return daily_points, today_pulse


def build_daily_strip_and_today(
    cycle: BudgetCycle,
    transactions: list[Transaction],
    current_ist_date: date,
    incomes: list[AdditionalIncome] | None = None,
) -> tuple[list[DailyPoint], TodayPulse]:
    income_list = incomes if incomes is not None else list(getattr(cycle, "incomes", []) or [])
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
                pre_cycle_ft_spent += t.amount_paise
            elif t.spent_date > cycle.end_date:
                post_cycle_ft_spent += t.amount_paise
            else:
                ft_by_date[t.spent_date] += t.amount_paise
        else:
            gen_by_date[t.spent_date] += t.amount_paise

    # Date-effective Food & Travel additional income accrual (B_d)
    ft_income_by_date: dict[date, int] = defaultdict(int)
    pre_cycle_ft_income = 0
    post_cycle_ft_income = 0
    for inc in income_list:
        if inc.pool == "food_travel":
            if inc.received_date < cycle.start_date:
                pre_cycle_ft_income += inc.amount_paise
            elif inc.received_date > cycle.end_date:
                post_cycle_ft_income += inc.amount_paise
            else:
                ft_income_by_date[inc.received_date] += inc.amount_paise

    budget_mode = getattr(cycle, "budget_mode", None) or DEFAULT_BUDGET_MODE
    if budget_mode == "weekly_carry_forward":
        return _build_weekly_carry_forward_strip_and_today(
            cycle=cycle,
            calendar_days=calendar_days,
            reference_date=reference_date,
            current_ist_date=current_ist_date,
            ft_by_date=ft_by_date,
            gen_by_date=gen_by_date,
            pre_cycle_ft_spent=pre_cycle_ft_spent,
            post_cycle_ft_spent=post_cycle_ft_spent,
            ft_income_by_date=ft_income_by_date,
            pre_cycle_ft_income=pre_cycle_ft_income,
            post_cycle_ft_income=post_cycle_ft_income,
        )

    daily_points: list[DailyPoint] = []
    running_spent = pre_cycle_ft_spent
    running_ft_income = pre_cycle_ft_income

    ref_raw_allowance = 0
    ref_effective_allowance = 0
    ref_locked_surplus = 0
    ref_remaining_days = 1
    ref_spent_today = 0
    ref_day_index = 1
    ref_budget_today = cycle.food_travel_budget_paise

    for offset in range(calendar_days):
        day_date = cycle.start_date + timedelta(days=offset)
        day_index = offset + 1
        spent_today = ft_by_date.get(day_date, 0)
        income_today = ft_income_by_date.get(day_date, 0)
        if day_date == cycle.end_date:
            spent_today += post_cycle_ft_spent
            income_today += post_cycle_ft_income

        running_ft_income += income_today
        budget_on_day = cycle.food_travel_budget_paise + running_ft_income

        raw_allow, eff_allow, locked_surplus, rem_days = calculate_day_allowance_paise(
            budget_paise=budget_on_day,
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
            ref_budget_today = budget_on_day

        running_spent = cumulative_after

    spent_through_ref = pre_cycle_ft_spent + sum(
        amt for dt, amt in ft_by_date.items() if dt <= reference_date
    )
    days_after_today = max(0, calendar_days - ref_day_index)

    if days_after_today > 0:
        tomorrow_date = reference_date + timedelta(days=1)
        income_through_tomorrow = pre_cycle_ft_income + sum(
            amt for dt, amt in ft_income_by_date.items() if dt <= tomorrow_date
        )
        _, tomorrow_eff, _, _ = calculate_day_allowance_paise(
            budget_paise=cycle.food_travel_budget_paise + income_through_tomorrow,
            spent_before_paise=spent_through_ref,
            day_index=ref_day_index + 1,
            nominal_days=cycle.nominal_days,
            daily_cap_paise=cycle.daily_cap_paise,
        )
    else:
        tomorrow_eff = max(0, ref_budget_today - spent_through_ref)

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
        is_pool_exhausted=spent_through_ref >= ref_budget_today,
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
