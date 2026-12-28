from __future__ import annotations

from datetime import date

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models import AdditionalIncome, BudgetCycle
from app.services.allowance import build_cycle_summary, build_daily_strip_and_today


def _build_client() -> TestClient:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app)


def test_date_effective_additional_income_math() -> None:
    """
    Verify Risk 2 mitigation:
    Adding +INR 420 to food_travel on Day 10 of a 30-day cycle (21 days remaining incl Day 10)
    keeps Days 1..9 at INR 100.00/day, and boosts Day 10 onward by +INR 20.00/day -> INR 120.00/day.
    """
    cycle = BudgetCycle(
        id=1,
        month_key="2026-12",
        label="December 2026",
        start_date=date(2026, 12, 1),
        end_date=date(2026, 12, 31),
        nominal_days=30,
        net_pool_paise=1_000_000,
        food_travel_budget_paise=300_000,
        budget_mode="monthly_rolling",
        status="active",
        is_sample=False,
    )
    incomes = [
        AdditionalIncome(
            id=1,
            cycle_id=1,
            pool="food_travel",
            source="Reimbursement",
            amount_paise=42_000,  # +INR 420
            received_date=date(2026, 12, 10),
            note="Travel reimbursement",
        ),
        AdditionalIncome(
            id=2,
            cycle_id=1,
            pool="general",
            source="Bonus",
            amount_paise=150_000,  # +INR 1,500
            received_date=date(2026, 12, 12),
            note="Spot bonus",
        ),
    ]

    strip, pulse_d10 = build_daily_strip_and_today(cycle, [], date(2026, 12, 10), incomes)
    strip_without, _ = build_daily_strip_and_today(cycle, [], date(2026, 12, 10), [])
    # Days 1..9 are completely unaffected by income received on Day 10
    assert [d.effective_allowance_paise for d in strip[:9]] == [
        d.effective_allowance_paise for d in strip_without[:9]
    ]
    # Day 10 (21 days left in 30-day nominal): +42,000 / 21 = exact +2,000 paise (+INR 20.00/day)
    assert pulse_d10.effective_allowance_paise - strip_without[9].effective_allowance_paise == 2_000

    summary = build_cycle_summary(cycle, [], incomes)
    assert summary.base_net_pool_paise == 1_000_000
    assert summary.food_travel_income_paise == 42_000
    assert summary.general_income_paise == 150_000
    assert summary.total_additional_income_paise == 192_000
    assert summary.food_travel_budget_paise == 342_000
    assert summary.general_budget_paise == 850_000
    assert summary.net_pool_paise == 1_192_000
    assert summary.net_saved_paise == 1_192_000


def test_incomes_lending_and_cycle_purge_api() -> None:
    client = _build_client()
    try:
        # 1. Open next cycle (e.g. 2026-12) and purge 2026-11; verify 2026-11 does NOT resurrect!
        dash0 = client.get("/api/dashboard").json()
        first_month = dash0["cycle"]["month_key"]
        next_cycle = client.post(f"/api/cycles/start-next?month={first_month}").json()
        next_month = next_cycle["month_key"]

        del_cycle = client.delete(f"/api/cycles/{first_month}")
        assert del_cycle.status_code == 200
        assert del_cycle.json()["deleted_cycle"] is True

        dash_after_purge = client.get("/api/dashboard").json()
        assert dash_after_purge["cycle"]["month_key"] == next_month
        months_left = [c["month_key"] for c in dash_after_purge["available_cycles"]]
        assert first_month not in months_left

        # 2. Add Additional Income to food_travel and general
        inc1 = client.post(
            "/api/incomes",
            json={
                "pool": "food_travel",
                "source": "Cashback",
                "amount_paise": 30_000,
                "cycle_id": dash_after_purge["cycle"]["id"],
                "received_date": dash_after_purge["cycle"]["start_date"],
                "note": "UPI cashback",
            },
        )
        assert inc1.status_code == 201

        dash_inc = client.get("/api/dashboard").json()
        assert dash_inc["cycle"]["food_travel_budget_paise"] == 430_000
        assert dash_inc["cycle"]["net_pool_paise"] == 1_030_000

        # 3. Lending: case-insensitive person grouping, partial repayment, and full settlement
        l1 = client.post(
            "/api/loans",
            json={
                "person_name": "Rahul Sharma",
                "principal_paise": 50_000,
                "note": "Dinner split",
            },
        )
        assert l1.status_code == 201
        l1_id = l1.json()["id"]

        l2 = client.post(
            "/api/loans",
            json={
                "person_name": "  rahul   sharma ",
                "principal_paise": 30_000,
                "note": "Auto fare",
            },
        )
        assert l2.status_code == 201

        overview = client.get("/api/loans").json()
        assert overview["open_people_count"] == 1
        assert overview["total_outstanding_paise"] == 80_000
        assert overview["people"][0]["person_name"] == "Rahul Sharma"
        assert overview["people"][0]["open_count"] == 2

        # Partial repayment of INR 200 on loan 1
        repay_part = client.post(f"/api/loans/{l1_id}/repay", json={"amount_paise": 20_000})
        assert repay_part.status_code == 200
        assert repay_part.json()["outstanding_paise"] == 30_000
        assert repay_part.json()["status"] == "open"

        # Dashboard reflects open receivables liquidity note
        dash_loans = client.get("/api/dashboard").json()
        assert dash_loans["open_loans_paise"] == 60_000
        assert dash_loans["open_loans_people_count"] == 1

        # Settle all for Rahul
        p_key = overview["people"][0]["person_key"]
        settle_all = client.post(f"/api/loans/person/{p_key}/settle-all")
        assert settle_all.status_code == 200
        assert settle_all.json()["settled_paise"] == 60_000

        overview_settled = client.get("/api/loans").json()
        assert overview_settled["total_outstanding_paise"] == 0
        assert overview_settled["open_people_count"] == 0
        assert len(overview_settled["settled_loans"]) == 2
    finally:
        app.dependency_overrides.clear()
