from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..config import today_ist
from ..database import get_db
from ..models import BudgetCycle, LoanRecord
from ..schemas import DashboardResponse
from ..services.allowance import (
    build_category_breakdown,
    build_cycle_summary,
    build_daily_strip_and_today,
)
from ..services.cycles import (
    ensure_current_cycle,
    get_or_create_cycle_for_month,
    parse_month_key,
    serialize_income,
    serialize_transaction,
)

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("", response_model=DashboardResponse)
def get_dashboard(
    month: str | None = Query(default=None, description="Cycle month YYYY-MM"),
    db: Session = Depends(get_db),
) -> DashboardResponse:
    current_cycle = ensure_current_cycle(db)
    today = today_ist()

    if month:
        try:
            parse_month_key(month)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        target_cycle = get_or_create_cycle_for_month(db, month)
    else:
        target_cycle = current_cycle

    stmt_target = (
        select(BudgetCycle)
        .options(
            selectinload(BudgetCycle.transactions),
            selectinload(BudgetCycle.incomes),
        )
        .where(BudgetCycle.id == target_cycle.id)
    )
    cycle = db.scalars(stmt_target).one()
    txns = list(cycle.transactions)
    incomes = list(cycle.incomes)

    summary = build_cycle_summary(cycle, txns, incomes)
    daily_strip, today_pulse = build_daily_strip_and_today(cycle, txns, today, incomes)
    breakdown = build_category_breakdown(txns)
    recent_txns = [serialize_transaction(t, cycle.month_key) for t in txns[:8]]
    recent_incomes = [serialize_income(i, cycle.month_key) for i in incomes[:8]]

    open_loans = db.scalars(
        select(LoanRecord).where(LoanRecord.status == "open")
    ).all()
    open_loans_paise = sum(max(0, l.principal_paise - l.repaid_paise) for l in open_loans)
    open_people_count = len({l.person_key for l in open_loans if l.principal_paise > l.repaid_paise})

    all_cycles = db.scalars(
        select(BudgetCycle)
        .options(
            selectinload(BudgetCycle.transactions),
            selectinload(BudgetCycle.incomes),
        )
        .order_by(BudgetCycle.month_key.desc())
    ).all()
    available_summaries = [
        build_cycle_summary(c, list(c.transactions), list(c.incomes)) for c in all_cycles
    ]

    return DashboardResponse(
        today_ist=today,
        cycle=summary,
        today=today_pulse,
        daily_strip=daily_strip,
        category_breakdown=breakdown,
        recent_transactions=recent_txns,
        recent_incomes=recent_incomes,
        open_loans_paise=open_loans_paise,
        open_loans_people_count=open_people_count,
        available_cycles=available_summaries,
    )
