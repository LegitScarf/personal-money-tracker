from __future__ import annotations

import csv
import io
import json
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from ..config import now_ist, today_ist
from ..database import get_db
from ..models import BudgetCycle, Transaction
from ..schemas import BackupPayload, SettingsRead, SettingsUpdate
from ..services.cycles import (
    ensure_current_cycle,
    format_month_key,
    get_or_create_cycle_for_month,
    get_or_create_settings,
    month_bounds,
    parse_month_key,
    seed_sample_multi_month_data,
    serialize_settings,
)

router = APIRouter(prefix="/api/settings", tags=["settings"])


@router.get("", response_model=SettingsRead)
def read_settings(db: Session = Depends(get_db)) -> SettingsRead:
    settings = get_or_create_settings(db)
    return serialize_settings(settings)


@router.patch("", response_model=SettingsRead)
def update_settings(
    payload: SettingsUpdate,
    db: Session = Depends(get_db),
) -> SettingsRead:
    settings = get_or_create_settings(db)

    new_net = payload.net_pool_paise if payload.net_pool_paise is not None else settings.net_pool_paise
    new_ft = (
        payload.food_travel_budget_paise
        if payload.food_travel_budget_paise is not None
        else settings.food_travel_budget_paise
    )
    if new_ft > new_net:
        raise HTTPException(
            status_code=400,
            detail="Food & travel budget cannot exceed the total monthly net pool.",
        )

    settings.net_pool_paise = new_net
    settings.food_travel_budget_paise = new_ft

    if payload.use_fixed_30_days is not None:
        settings.use_fixed_30_days = payload.use_fixed_30_days

    if payload.clear_daily_cap:
        settings.daily_cap_paise = None
    elif payload.daily_cap_paise is not None:
        settings.daily_cap_paise = payload.daily_cap_paise

    if payload.default_theme is not None:
        settings.default_theme = payload.default_theme

    if payload.quick_presets is not None:
        settings.quick_presets_json = json.dumps([p.model_dump() for p in payload.quick_presets])

    if payload.apply_to_active_cycle:
        active_cycles = db.scalars(
            select(BudgetCycle).where(BudgetCycle.status == "active")
        ).all()
        for cycle in active_cycles:
            year, month = parse_month_key(cycle.month_key)
            _, _, cal_days = month_bounds(year, month)
            cycle.net_pool_paise = settings.net_pool_paise
            cycle.food_travel_budget_paise = settings.food_travel_budget_paise
            cycle.nominal_days = 30 if settings.use_fixed_30_days else cal_days
            cycle.daily_cap_paise = settings.daily_cap_paise

    db.commit()
    db.refresh(settings)
    return serialize_settings(settings)


@router.post("/sample-data/load")
def load_sample_data(db: Session = Depends(get_db)) -> dict[str, int]:
    created = seed_sample_multi_month_data(db)
    return {"created": created}


@router.delete("/sample-data")
def clear_sample_data(db: Session = Depends(get_db)) -> dict[str, int]:
    result = db.execute(delete(Transaction).where(Transaction.is_sample.is_(True)))
    deleted_txns = result.rowcount or 0
    db.commit()

    current_key = format_month_key(today_ist())
    cycles = db.scalars(
        select(BudgetCycle).options(selectinload(BudgetCycle.transactions))
    ).all()
    for c in cycles:
        if c.month_key != current_key and len(c.transactions) == 0:
            db.delete(c)
    db.commit()
    return {"deleted": deleted_txns}


@router.get("/export.csv")
def export_csv(db: Session = Depends(get_db)) -> Response:
    ensure_current_cycle(db)
    txns = db.scalars(
        select(Transaction)
        .options(selectinload(Transaction.cycle))
        .order_by(Transaction.spent_date.desc(), Transaction.id.desc())
    ).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        ["id", "cycle_month", "spent_date", "pool", "category", "amount_inr", "amount_paise", "note", "is_sample"]
    )
    for t in txns:
        writer.writerow(
            [
                t.id,
                t.cycle.month_key if t.cycle else "",
                t.spent_date.isoformat(),
                t.pool,
                t.category,
                f"{t.amount_paise / 100:.2f}",
                t.amount_paise,
                t.note,
                t.is_sample,
            ]
        )

    filename = f"tracker-ledger-{today_ist().isoformat()}.csv"
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/backup.json", response_model=BackupPayload)
def export_backup_json(db: Session = Depends(get_db)) -> BackupPayload:
    ensure_current_cycle(db)
    settings = get_or_create_settings(db)
    cycles = db.scalars(
        select(BudgetCycle)
        .options(selectinload(BudgetCycle.transactions))
        .order_by(BudgetCycle.month_key.asc())
    ).all()

    cycles_data = []
    for c in cycles:
        cycles_data.append(
            {
                "month_key": c.month_key,
                "label": c.label,
                "start_date": c.start_date.isoformat(),
                "end_date": c.end_date.isoformat(),
                "nominal_days": c.nominal_days,
                "net_pool_paise": c.net_pool_paise,
                "food_travel_budget_paise": c.food_travel_budget_paise,
                "daily_cap_paise": c.daily_cap_paise,
                "status": c.status,
                "transactions": [
                    {
                        "pool": t.pool,
                        "category": t.category,
                        "amount_paise": t.amount_paise,
                        "spent_date": t.spent_date.isoformat(),
                        "note": t.note,
                        "is_sample": t.is_sample,
                    }
                    for t in sorted(c.transactions, key=lambda x: (x.spent_date, x.id))
                ],
            }
        )

    return BackupPayload(
        version=1,
        exported_at=now_ist(),
        settings=serialize_settings(settings),
        cycles=cycles_data,
    )


@router.post("/restore")
def restore_backup_json(
    payload: BackupPayload,
    db: Session = Depends(get_db),
) -> dict[str, int]:
    settings = get_or_create_settings(db)
    s_in = payload.settings
    if s_in.food_travel_budget_paise > s_in.net_pool_paise:
        raise HTTPException(status_code=400, detail="Invalid backup budget bounds")

    settings.net_pool_paise = s_in.net_pool_paise
    settings.food_travel_budget_paise = s_in.food_travel_budget_paise
    settings.use_fixed_30_days = s_in.use_fixed_30_days
    settings.daily_cap_paise = s_in.daily_cap_paise
    settings.default_theme = s_in.default_theme
    settings.quick_presets_json = json.dumps([p.model_dump() for p in s_in.quick_presets])

    db.execute(delete(Transaction))
    db.execute(delete(BudgetCycle))
    db.commit()

    restored_txns = 0
    for c_raw in payload.cycles:
        m_key = str(c_raw["month_key"])
        parse_month_key(m_key)
        cycle = get_or_create_cycle_for_month(db, m_key, settings=settings)
        cycle.nominal_days = int(c_raw.get("nominal_days", cycle.nominal_days))
        cycle.net_pool_paise = int(c_raw.get("net_pool_paise", cycle.net_pool_paise))
        cycle.food_travel_budget_paise = int(
            c_raw.get("food_travel_budget_paise", cycle.food_travel_budget_paise)
        )
        cycle.daily_cap_paise = c_raw.get("daily_cap_paise")
        cycle.status = str(c_raw.get("status", cycle.status))
        db.flush()

        for t_raw in c_raw.get("transactions", []):
            db.add(
                Transaction(
                    cycle_id=cycle.id,
                    pool=str(t_raw["pool"]),
                    category=str(t_raw["category"]),
                    amount_paise=int(t_raw["amount_paise"]),
                    spent_date=date.fromisoformat(str(t_raw["spent_date"])),
                    note=str(t_raw.get("note", "")),
                    is_sample=bool(t_raw.get("is_sample", False)),
                )
            )
            restored_txns += 1

    db.commit()
    ensure_current_cycle(db)
    return {"cycles": len(payload.cycles), "transactions": restored_txns}
