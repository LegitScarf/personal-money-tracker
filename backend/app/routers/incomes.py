from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..config import today_ist
from ..database import get_db
from ..models import AdditionalIncome, BudgetCycle
from ..schemas import (
    AdditionalIncomeCreate,
    AdditionalIncomeRead,
    AdditionalIncomeUpdate,
)
from ..services.allowance import next_month_key_for
from ..services.cycles import (
    ensure_current_cycle,
    format_month_key,
    get_or_create_cycle_for_month,
    parse_month_key,
    serialize_income,
)

router = APIRouter(prefix="/api/incomes", tags=["incomes"])


@router.get("", response_model=list[AdditionalIncomeRead])
def list_incomes(
    month: str | None = Query(default=None, description="YYYY-MM or 'all'"),
    pool: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[AdditionalIncomeRead]:
    current_cycle = ensure_current_cycle(db)
    stmt = select(AdditionalIncome).options(selectinload(AdditionalIncome.cycle))

    if month and month != "all":
        try:
            parse_month_key(month)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        cycle = get_or_create_cycle_for_month(db, month)
        stmt = stmt.where(AdditionalIncome.cycle_id == cycle.id)
    elif month is None:
        stmt = stmt.where(AdditionalIncome.cycle_id == current_cycle.id)

    if pool in ("food_travel", "general"):
        stmt = stmt.where(AdditionalIncome.pool == pool)

    stmt = stmt.order_by(AdditionalIncome.received_date.desc(), AdditionalIncome.id.desc())
    rows = db.scalars(stmt).all()
    return [serialize_income(i) for i in rows]


@router.post("", response_model=AdditionalIncomeRead, status_code=status.HTTP_201_CREATED)
def create_income(
    payload: AdditionalIncomeCreate,
    db: Session = Depends(get_db),
) -> AdditionalIncomeRead:
    ensure_current_cycle(db)
    inc_date = payload.received_date or today_ist()

    if payload.cycle_id is not None:
        cycle = db.get(BudgetCycle, payload.cycle_id)
        if cycle is None:
            raise HTTPException(status_code=404, detail="Target budget cycle not found")
    elif payload.assign_to_next_cycle:
        next_key = next_month_key_for(inc_date)
        cycle = get_or_create_cycle_for_month(db, next_key)
    else:
        cycle = get_or_create_cycle_for_month(db, format_month_key(inc_date))

    inc = AdditionalIncome(
        cycle_id=cycle.id,
        pool=payload.pool,
        source=payload.source.strip(),
        amount_paise=payload.amount_paise,
        received_date=inc_date,
        note=payload.note.strip(),
    )
    db.add(inc)
    db.commit()
    db.refresh(inc)
    return serialize_income(inc, cycle.month_key)


@router.patch("/{inc_id}", response_model=AdditionalIncomeRead)
def update_income(
    inc_id: int,
    payload: AdditionalIncomeUpdate,
    db: Session = Depends(get_db),
) -> AdditionalIncomeRead:
    stmt = (
        select(AdditionalIncome)
        .options(selectinload(AdditionalIncome.cycle))
        .where(AdditionalIncome.id == inc_id)
    )
    inc = db.scalars(stmt).first()
    if inc is None:
        raise HTTPException(status_code=404, detail="Additional income record not found")

    old_date_month = format_month_key(inc.received_date)
    was_standard_cycle = inc.cycle.month_key == old_date_month

    if payload.pool is not None:
        inc.pool = payload.pool
    if payload.source is not None:
        inc.source = payload.source.strip()
    if payload.amount_paise is not None:
        inc.amount_paise = payload.amount_paise
    if payload.note is not None:
        inc.note = payload.note.strip()
    if payload.received_date is not None:
        inc.received_date = payload.received_date
        if payload.cycle_id is None and was_standard_cycle:
            new_cycle = get_or_create_cycle_for_month(db, format_month_key(payload.received_date))
            inc.cycle_id = new_cycle.id
    if payload.cycle_id is not None:
        target = db.get(BudgetCycle, payload.cycle_id)
        if target is None:
            raise HTTPException(status_code=404, detail="Target budget cycle not found")
        inc.cycle_id = target.id

    db.commit()
    refreshed = db.scalars(stmt).one()
    return serialize_income(refreshed)


@router.delete("/{inc_id}", response_model=AdditionalIncomeRead)
def delete_income(
    inc_id: int,
    db: Session = Depends(get_db),
) -> AdditionalIncomeRead:
    stmt = (
        select(AdditionalIncome)
        .options(selectinload(AdditionalIncome.cycle))
        .where(AdditionalIncome.id == inc_id)
    )
    inc = db.scalars(stmt).first()
    if inc is None:
        raise HTTPException(status_code=404, detail="Additional income record not found")

    snapshot = serialize_income(inc)
    db.delete(inc)
    db.commit()
    return snapshot
