from __future__ import annotations

from datetime import date

from app.models import BudgetCycle, Transaction
from app.services.allowance import (
    build_cycle_summary,
    build_daily_strip_and_today,
    calculate_day_allowance_paise,
)


def _make_nov_cycle(daily_cap_paise: int | None = None, nominal_days: int = 30) -> BudgetCycle:
    return BudgetCycle(
        id=1,
        month_key="2026-11",
        label="November 2026",
        start_date=date(2026, 11, 1),
        end_date=date(2026, 11, 30),
        nominal_days=nominal_days,
        net_pool_paise=1_000_000,          # INR 10,000
        food_travel_budget_paise=300_000,  # INR 3,000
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
