from __future__ import annotations

from datetime import date

from app.models import AdditionalIncome, BudgetCycle, Transaction
from app.services.allowance import (
    build_cycle_summary,
    build_daily_strip_and_today,
    calculate_day_allowance_paise,
    distribute_paise_exact,
    partition_month_into_4_weeks,
)


def _make_nov_cycle(
    daily_cap_paise: int | None = None,
    nominal_days: int = 30,
    budget_mode: str = "monthly_rolling",
) -> BudgetCycle:
    return BudgetCycle(
        id=1,
        month_key="2026-11",
        label="November 2026",
        start_date=date(2026, 11, 1),
        end_date=date(2026, 11, 30),
        nominal_days=nominal_days,
        net_pool_paise=1_000_000,          # INR 10,000
        food_travel_budget_paise=300_000,  # INR 3,000
        budget_mode=budget_mode,
        daily_cap_paise=daily_cap_paise,
        status="active",
        is_sample=False,
    )


def _make_jan_2027_weekly_cycle(daily_cap_paise: int | None = None) -> BudgetCycle:
    return BudgetCycle(
        id=2,
        month_key="2027-01",
        label="January 2027",
        start_date=date(2027, 1, 1),
        end_date=date(2027, 1, 31),
        nominal_days=31,
        net_pool_paise=1_000_000,          # INR 10,000
        food_travel_budget_paise=400_000,  # INR 4,000 (4000:6000)
        budget_mode="weekly_carry_forward",
        daily_cap_paise=daily_cap_paise,
        status="active",
        is_sample=False,
    )


def test_product_idea_exact_day1_and_day2_rolling_math() -> None:
    """
    Verify exact example from Product Idea.txt:
    - INR 3,000 over 30 days = INR 100.00/day (10,000 paise) on Day 1.
    - Spend INR 25.00 (2,500 paise) on Day 1 -> INR 75.00 left.
    - Day 2 allowance = (3,000 - 25) / 29 = 2,975 / 29 = INR 102.59 (10,259 paise).
    """
    cycle = _make_nov_cycle()
    txns = [
        Transaction(
            id=1,
            cycle_id=1,
            pool="food_travel",
            category="Meals",
            amount_paise=2500,
            spent_date=date(2026, 11, 1),
            note="Breakfast",
        )
    ]

    strip, pulse_day1 = build_daily_strip_and_today(cycle, txns, date(2026, 11, 1))
    assert strip[0].raw_allowance_paise == 10_000
    assert strip[0].spent_paise == 2_500
    assert strip[0].remaining_today_paise == 7_500
    assert pulse_day1.tomorrow_allowance_paise == 10_259
    assert pulse_day1.tomorrow_delta_paise == 259

    strip_d2, pulse_day2 = build_daily_strip_and_today(cycle, txns, date(2026, 11, 2))
    assert strip_d2[1].raw_allowance_paise == 10_259
    assert pulse_day2.effective_allowance_paise == 10_259


def test_overspend_reduces_subsequent_days_and_clamps_at_zero() -> None:
    # Overspend INR 150 on Day 1 -> (3000 - 150) / 29 = 2850 / 29 = INR 98.28 (9,828 paise)
    raw, eff, locked, rem = calculate_day_allowance_paise(
        budget_paise=300_000,
        spent_before_paise=15_000,
        day_index=2,
        nominal_days=30,
    )
    assert raw == 9_828
    assert eff == 9_828
    assert locked == 0
    assert rem == 29

    # Exhaust entire INR 3,000 budget -> clamps cleanly to 0
    raw_zero, eff_zero, _, _ = calculate_day_allowance_paise(
        budget_paise=300_000,
        spent_before_paise=320_000,
        day_index=20,
        nominal_days=30,
    )
    assert raw_zero == 0
    assert eff_zero == 0


def test_daily_cap_windfall_mitigation() -> None:
    # Unspent INR 2,000 entering Day 26 (5 days left -> raw INR 400/day), capped at INR 150/day
    cycle = _make_nov_cycle(daily_cap_paise=15_000)
    txns = [
        Transaction(
            id=1,
            cycle_id=1,
            pool="food_travel",
            category="Meals",
            amount_paise=100_000,
            spent_date=date(2026, 11, 10),
            note="First 25 days",
        )
    ]
    _, pulse = build_daily_strip_and_today(cycle, txns, date(2026, 11, 26))
    assert pulse.raw_allowance_paise == 40_000        # INR 400.00 uncapped
    assert pulse.effective_allowance_paise == 15_000  # INR 150.00 capped
    assert pulse.locked_surplus_daily_paise == 25_000


def test_pool_overrun_spillover_and_net_savings_identity() -> None:
    cycle = _make_nov_cycle()
    txns = [
        Transaction(
            id=1,
            cycle_id=1,
            pool="food_travel",
            category="Meals",
            amount_paise=340_000,  # INR 3,400 -> INR 400 overrun
            spent_date=date(2026, 11, 15),
            note="Food & travel total",
        ),
        Transaction(
            id=2,
            cycle_id=1,
            pool="general",
            category="Shopping",
            amount_paise=200_000,  # INR 2,000 general spend
            spent_date=date(2026, 11, 18),
            note="Jacket",
        ),
    ]
    summary = build_cycle_summary(cycle, txns)
    assert summary.food_travel_overrun_paise == 40_000
    assert summary.food_travel_remaining_paise == 0
    assert summary.general_remaining_paise == 500_000            # 7,000 - 2,000 = 5,000 nominal
    assert summary.general_effective_remaining_paise == 460_000  # 5,000 - 400 overrun = 4,600 true remaining
    assert summary.total_spent_paise == 540_000
    assert summary.net_saved_paise == 460_000
    assert summary.total_spent_paise + summary.net_saved_paise == summary.net_pool_paise


def test_balanced_4_week_partition_and_exact_paise_conservation() -> None:
    assert partition_month_into_4_weeks(31) == [8, 8, 8, 7]
    assert partition_month_into_4_weeks(30) == [8, 8, 7, 7]
    assert partition_month_into_4_weeks(29) == [8, 7, 7, 7]
    assert partition_month_into_4_weeks(28) == [7, 7, 7, 7]

    # Exact paise conservation for INR 1,000 across 7-day and 8-day weeks
    w7 = distribute_paise_exact(100_000, 7)
    assert sum(w7) == 100_000
    assert w7 == [14_286, 14_286, 14_286, 14_286, 14_286, 14_285, 14_285]

    w8 = distribute_paise_exact(100_000, 8)
    assert sum(w8) == 100_000
    assert w8 == [12_500] * 8


def test_jan_2027_weekly_carry_forward_and_continuous_week_boundary() -> None:
    """
    January 2027 (31 days -> [8, 8, 8, 7], INR 4,000 / 4 = INR 1,000 per week):
    - W1..W3 base = INR 125.00/day (12,500 paise); W4 base = INR 142.86/142.85/day.
    - Day 1 spend INR 50.00 -> +INR 75.00 carries directly to Day 2 (125 + 75 = INR 200.00).
    - Day 2 spend INR 350.00 -> -INR 150.00 deficit carries to Day 3 (125 - 150 = -25 -> displayed 0,
      remaining -25; carries -25 into Day 4 -> 125 - 25 = INR 100.00).
    - Carry continues seamlessly across Week 1 (Day 8) into Week 2 (Day 9).
    """
    cycle = _make_jan_2027_weekly_cycle()
    txns = [
        Transaction(
            id=1,
            cycle_id=2,
            pool="food_travel",
            category="Meals",
            amount_paise=5_000,   # INR 50 on Day 1
            spent_date=date(2027, 1, 1),
            note="Day 1 meal",
        ),
        Transaction(
            id=2,
            cycle_id=2,
            pool="food_travel",
            category="Meals",
            amount_paise=35_000,  # INR 350 on Day 2 (heavy overspend)
            spent_date=date(2027, 1, 2),
            note="Day 2 big outing",
        ),
    ]

    strip, pulse_d1 = build_daily_strip_and_today(cycle, txns, date(2027, 1, 1))
    assert len(strip) == 31
    assert sum(d.base_daily_paise for d in strip) == 400_000

    # Day 1: base 12,500, carry_in 0, spent 5,000 -> remaining 7,500 -> Day 2 gets 12,500 + 7,500 = 20,000
    assert strip[0].week_index == 1
    assert strip[0].base_daily_paise == 12_500
    assert strip[0].effective_allowance_paise == 12_500
    assert strip[0].remaining_today_paise == 7_500
    assert pulse_d1.tomorrow_allowance_paise == 20_000
    assert pulse_d1.week_budget_paise == 100_000
    assert pulse_d1.week_spent_paise == 40_000
    assert pulse_d1.week_remaining_paise == 60_000

    # Day 2: base 12,500 + carry 7,500 = 20,000; spend 35,000 -> carry_out -15,000
    assert strip[1].effective_allowance_paise == 20_000
    assert strip[1].carry_out_paise == -15_000

    # Day 3: base 12,500 + carry -15,000 = -2,500 -> effective 0, remaining -2,500, carry_out -2,500
    assert strip[2].raw_allowance_paise == 0
    assert strip[2].effective_allowance_paise == 0
    assert strip[2].remaining_today_paise == -2_500
    assert strip[2].carry_out_paise == -2_500

    # Day 4: base 12,500 + carry -2,500 = 10,000
    assert strip[3].effective_allowance_paise == 10_000

    # Week 1 -> Week 2 continuous boundary (Day 8 -> Day 9):
    # Cumulative base through Day 8 = 100,000; total spent = 40,000 -> Day 8 carry_out = 60,000
    assert strip[7].week_index == 1
    assert strip[7].week_day_index == 8
    assert strip[7].carry_out_paise == 60_000
    # Day 9 (Week 2 Day 1): base 12,500 + carry_in 60,000 = 72,500
    assert strip[8].week_index == 2
    assert strip[8].week_day_index == 1
    assert strip[8].carry_in_paise == 60_000
    assert strip[8].effective_allowance_paise == 72_500

    # Week 4 starts on Day 25 with 7-day base (14,286 paise)
    assert strip[24].week_index == 4
    assert strip[24].week_total_days == 7
    assert strip[24].base_daily_paise == 14_286


def test_weekly_carry_forward_additional_income_adds_on_received_date() -> None:
    cycle = _make_jan_2027_weekly_cycle()
    incomes = [
        AdditionalIncome(
            id=1,
            cycle_id=2,
            pool="food_travel",
            source="Cashback",
            amount_paise=20_000,  # +INR 200 on Day 3
            received_date=date(2027, 1, 3),
            note="Card cashback",
        )
    ]
    strip, pulse_d3 = build_daily_strip_and_today(cycle, [], date(2027, 1, 3), incomes)
    # Day 1: 12,500; Day 2: 25,000; Day 3: 37,500 + 20,000 = 57,500
    assert strip[0].effective_allowance_paise == 12_500
    assert strip[1].effective_allowance_paise == 25_000
    assert pulse_d3.effective_allowance_paise == 57_500
    assert pulse_d3.week_budget_paise == 120_000
