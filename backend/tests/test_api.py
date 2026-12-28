from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import today_ist
from app.database import Base, get_db
from app.main import app


def _build_test_client() -> TestClient:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app)


def test_full_api_lifecycle() -> None:
    client = _build_test_client()

    # 1. Health & initial dashboard
    health = client.get("/api/health")
    assert health.status_code == 200

    dash = client.get("/api/dashboard").json()
    assert dash["cycle"]["net_pool_paise"] == 1_000_000
    assert dash["cycle"]["food_travel_budget_paise"] == 400_000
    assert dash["cycle"]["budget_mode"] == "weekly_carry_forward"
    assert dash["cycle"]["net_saved_paise"] == 1_000_000

    # 2. Create Food & Travel transaction on Day 1 of current cycle
    start_date_str = dash["cycle"]["start_date"]
    create_res = client.post(
        "/api/transactions",
        json={
            "pool": "food_travel",
            "category": "Meals",
            "amount_paise": 2500,
            "spent_date": start_date_str,
            "note": "Morning idli & coffee",
        },
    )
    assert create_res.status_code == 201
    tx_id = create_res.json()["id"]

    # 3. Verify carry-forward math updates across daily strip
    dash_after = client.get("/api/dashboard").json()
    d0 = dash_after["daily_strip"][0]
    d1 = dash_after["daily_strip"][1]
    assert d0["spent_paise"] == 2500
    assert d1["raw_allowance_paise"] == d1["base_daily_paise"] + (d0["base_daily_paise"] - 2500)
    assert dash_after["cycle"]["net_saved_paise"] == 997_500

    # 4. Update & Delete (returning snapshot for Undo)
    patch_res = client.patch(f"/api/transactions/{tx_id}", json={"amount_paise": 5000})
    assert patch_res.status_code == 200
    assert patch_res.json()["amount_paise"] == 5000

    del_res = client.delete(f"/api/transactions/{tx_id}")
    assert del_res.status_code == 200
    assert del_res.json()["amount_paise"] == 5000

    # 5. Next-cycle salary-day assignment (Risk 2 mitigation)
    next_cycle_tx = client.post(
        "/api/transactions",
        json={
            "pool": "food_travel",
            "category": "Groceries",
            "amount_paise": 12000,
            "spent_date": today_ist().isoformat(),
            "note": "Next month staples after salary credit",
            "assign_to_next_cycle": True,
        },
    )
    assert next_cycle_tx.status_code == 201
    assert next_cycle_tx.json()["month_key"] != dash["cycle"]["month_key"]

    # 6. Sample data load, history, backup & clear
    load_res = client.post("/api/settings/sample-data/load")
    assert load_res.status_code == 200
    assert load_res.json()["created"] > 0

    hist = client.get("/api/cycles/history").json()
    assert hist["has_sample_data"] is True
    assert len(hist["cycles"]) >= 3

    csv_res = client.get("/api/settings/export.csv")
    assert csv_res.status_code == 200
    assert "cycle_month,spent_date,pool" in csv_res.text

    backup = client.get("/api/settings/backup.json").json()
    restore = client.post("/api/settings/restore", json=backup)
    assert restore.status_code == 200

    clear_res = client.delete("/api/settings/sample-data")
    assert clear_res.status_code == 200
    assert clear_res.json()["deleted"] > 0

    app.dependency_overrides.clear()
