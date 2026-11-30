from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from ..database import get_db
from ..models import AdditionalIncome, BudgetCycle, Transaction
from ..schemas import CycleSummary, HistoryResponse
from ..services.allowance import build_cycle_summary, next_month_key_for
from ..services.cycles import ensure_current_cycle, get_or_create_cycle_for_month, parse_month_key

router = APIRouter(prefix="/api/cycles", tags=["cycles"])


@router.get("/history", response_model=HistoryResponse)
def get_history(db: Session = Depends(get_db)) -> HistoryResponse:
    ensure_current_cycle(db)

    cycles = db.scalars(
        select(BudgetCycle)
        .options(
            selectinload(BudgetCycle.transactions),
            selectinload(BudgetCycle.incomes),
        )
        .order_by(BudgetCycle.month_key.desc())
    ).all()

    summaries = [
        build_cycle_summary(c, list(c.transactions), list(c.incomes)) for c in cycles
    ]

    all_time_pool = sum(s.net_pool_paise for s in summaries)
    all_time_add_income = sum(s.total_additional_income_paise for s in summaries)
    all_time_spent = sum(s.total_spent_paise for s in summaries)
    all_time_saved = sum(s.net_saved_paise for s in summaries)
    all_time_ft_saved = sum(s.food_travel_saved_paise for s in summaries)
    avg_saved = int(round(all_time_saved / len(summaries))) if summaries else 0

    has_sample = (
        db.scalars(select(Transaction.id).where(Transaction.is_sample.is_(True))).first()
        is not None
    )

    return HistoryResponse(
        cycles=summaries,
        all_time_net_pool_paise=all_time_pool,
        all_time_additional_income_paise=all_time_add_income,
        all_time_spent_paise=all_time_spent,
        all_time_saved_paise=all_time_saved,
        all_time_food_travel_saved_paise=all_time_ft_saved,
        average_monthly_saved_paise=avg_saved,
        has_sample_data=has_sample,
    )


@router.post("/start-next", response_model=CycleSummary)
def close_and_start_next_cycle(
    month: str | None = None,
    db: Session = Depends(get_db),
) -> CycleSummary:
    current = ensure_current_cycle(db)
    if month:
        try:
            parse_month_key(month)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        source = get_or_create_cycle_for_month(db, month)
    else:
        source = current

    source.status = "closed"
    db.commit()

    next_key = next_month_key_for(source.start_date)
    next_cycle = get_or_create_cycle_for_month(db, next_key)
    next_cycle.status = "active"
    db.commit()

    refreshed = db.scalars(
        select(BudgetCycle)
        .options(
            selectinload(BudgetCycle.transactions),
            selectinload(BudgetCycle.incomes),
        )
        .where(BudgetCycle.id == next_cycle.id)
    ).one()
    return build_cycle_summary(refreshed, list(refreshed.transactions), list(refreshed.incomes))


@router.delete("/{month_key}")
def delete_or_clear_cycle(
    month_key: str,
    transactions_only: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> dict[str, str | int | bool]:
    try:
        parse_month_key(month_key)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    cycle = db.scalars(
        select(BudgetCycle)
        .options(
            selectinload(BudgetCycle.transactions),
            selectinload(BudgetCycle.incomes),
        )
        .where(BudgetCycle.month_key == month_key)
    ).first()
    if cycle is None:
        raise HTTPException(status_code=404, detail=f"Cycle {month_key} not found")

    record_count = len(cycle.transactions) + len(cycle.incomes)

    if transactions_only:
        db.execute(delete(Transaction).where(Transaction.cycle_id == cycle.id))
        db.execute(delete(AdditionalIncome).where(AdditionalIncome.cycle_id == cycle.id))
        db.commit()
        return {
            "month_key": month_key,
            "deleted_cycle": False,
            "deleted_records": record_count,
        }

    db.delete(cycle)
    db.commit()

    # Ensure at least one cycle always exists if user purged the only cycle in DB
    remaining_any = db.scalars(select(BudgetCycle.id)).first()
    if remaining_any is None:
        ensure_current_cycle(db)
    else:
        has_active = db.scalars(
            select(BudgetCycle.id).where(BudgetCycle.status == "active")
        ).first()
        if has_active is None:
            newest = db.scalars(
                select(BudgetCycle).order_by(BudgetCycle.month_key.desc())
            ).first()
            if newest is not None:
                newest.status = "active"
                db.commit()

    return {
        "month_key": month_key,
        "deleted_cycle": True,
        "deleted_records": record_count,
    }
