from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..config import today_ist
from ..database import get_db
from ..models import BudgetCycle, Transaction
from ..schemas import TransactionCreate, TransactionRead, TransactionUpdate
from ..services.allowance import next_month_key_for
from ..services.cycles import (
    ensure_current_cycle,
    format_month_key,
    get_or_create_cycle_for_month,
    parse_month_key,
    serialize_transaction,
)

router = APIRouter(prefix="/api/transactions", tags=["transactions"])


@router.get("", response_model=list[TransactionRead])
def list_transactions(
    month: str | None = Query(default=None, description="YYYY-MM or 'all'"),
    pool: str | None = Query(default=None),
    category: str | None = Query(default=None),
    q: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[TransactionRead]:
    current_cycle = ensure_current_cycle(db)

    stmt = select(Transaction).options(selectinload(Transaction.cycle))

    if month and month != "all":
        try:
            parse_month_key(month)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        cycle = get_or_create_cycle_for_month(db, month)
        stmt = stmt.where(Transaction.cycle_id == cycle.id)
    elif month is None:
        stmt = stmt.where(Transaction.cycle_id == current_cycle.id)

    if pool in ("food_travel", "general"):
        stmt = stmt.where(Transaction.pool == pool)

    if category:
        stmt = stmt.where(Transaction.category == category)

    if q and q.strip():
        needle = f"%{q.strip()}%"
        stmt = stmt.where(
            (Transaction.note.ilike(needle)) | (Transaction.category.ilike(needle))
        )

    stmt = stmt.order_by(Transaction.spent_date.desc(), Transaction.id.desc())
    rows = db.scalars(stmt).all()
    return [serialize_transaction(t) for t in rows]


@router.post("", response_model=TransactionRead, status_code=status.HTTP_201_CREATED)
def create_transaction(
    payload: TransactionCreate,
    db: Session = Depends(get_db),
) -> TransactionRead:
    ensure_current_cycle(db)
    tx_date = payload.spent_date or today_ist()

    if payload.cycle_id is not None:
        cycle = db.get(BudgetCycle, payload.cycle_id)
        if cycle is None:
            raise HTTPException(status_code=404, detail="Target budget cycle not found")
    elif payload.assign_to_next_cycle:
        next_key = next_month_key_for(tx_date)
        cycle = get_or_create_cycle_for_month(db, next_key)
    else:
        cycle = get_or_create_cycle_for_month(db, format_month_key(tx_date))

    txn = Transaction(
        cycle_id=cycle.id,
        pool=payload.pool,
        category=payload.category.strip(),
        amount_paise=payload.amount_paise,
        spent_date=tx_date,
        note=payload.note.strip(),
        is_sample=False,
    )
    db.add(txn)
    db.commit()
    db.refresh(txn)
    return serialize_transaction(txn, cycle.month_key)


@router.patch("/{tx_id}", response_model=TransactionRead)
def update_transaction(
    tx_id: int,
    payload: TransactionUpdate,
    db: Session = Depends(get_db),
) -> TransactionRead:
    stmt = select(Transaction).options(selectinload(Transaction.cycle)).where(Transaction.id == tx_id)
    txn = db.scalars(stmt).first()
    if txn is None:
        raise HTTPException(status_code=404, detail="Transaction not found")

    old_date_month = format_month_key(txn.spent_date)
    was_standard_cycle = txn.cycle.month_key == old_date_month

    if payload.pool is not None:
        txn.pool = payload.pool
    if payload.category is not None:
        txn.category = payload.category.strip()
    if payload.amount_paise is not None:
        txn.amount_paise = payload.amount_paise
    if payload.note is not None:
        txn.note = payload.note.strip()
    if payload.spent_date is not None:
        txn.spent_date = payload.spent_date
        if payload.cycle_id is None and was_standard_cycle:
            new_cycle = get_or_create_cycle_for_month(db, format_month_key(payload.spent_date))
            txn.cycle_id = new_cycle.id
    if payload.cycle_id is not None:
        target = db.get(BudgetCycle, payload.cycle_id)
        if target is None:
            raise HTTPException(status_code=404, detail="Target budget cycle not found")
        txn.cycle_id = target.id

    txn.is_sample = False
    db.commit()
    stmt_refreshed = (
        select(Transaction).options(selectinload(Transaction.cycle)).where(Transaction.id == tx_id)
    )
    refreshed = db.scalars(stmt_refreshed).one()
    return serialize_transaction(refreshed)


@router.delete("/{tx_id}", response_model=TransactionRead)
def delete_transaction(
    tx_id: int,
    db: Session = Depends(get_db),
) -> TransactionRead:
    stmt = select(Transaction).options(selectinload(Transaction.cycle)).where(Transaction.id == tx_id)
    txn = db.scalars(stmt).first()
    if txn is None:
        raise HTTPException(status_code=404, detail="Transaction not found")

    snapshot = serialize_transaction(txn)
    db.delete(txn)
    db.commit()
    return snapshot
