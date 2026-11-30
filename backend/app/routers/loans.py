from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import today_ist
from ..database import get_db
from ..models import LoanRecord
from ..schemas import (
    LendingOverviewResponse,
    LoanCreate,
    LoanRead,
    LoanRepayRequest,
    LoanUpdate,
    PersonDebtSummary,
)
from ..services.cycles import normalize_person_name, serialize_loan

router = APIRouter(prefix="/api/loans", tags=["loans"])


@router.get("", response_model=LendingOverviewResponse)
def get_lending_overview(db: Session = Depends(get_db)) -> LendingOverviewResponse:
    rows = db.scalars(
        select(LoanRecord).order_by(LoanRecord.lent_date.desc(), LoanRecord.id.desc())
    ).all()

    canonical_names: dict[str, str] = {}
    for r in rows:
        if r.person_key not in canonical_names:
            canonical_names[r.person_key] = r.person_name

    known_people = sorted(set(canonical_names.values()), key=lambda s: s.casefold())

    grouped_open: dict[str, list[LoanRecord]] = {}
    settled_loans: list[LoanRead] = []
    total_principal_lent = 0
    total_collected = 0
    total_outstanding = 0

    for r in rows:
        total_principal_lent += r.principal_paise
        total_collected += r.repaid_paise
        rem = max(0, r.principal_paise - r.repaid_paise)
        if r.status == "open" and rem > 0:
            total_outstanding += rem
            grouped_open.setdefault(r.person_key, []).append(r)
        else:
            settled_loans.append(serialize_loan(r))

    people_summaries: list[PersonDebtSummary] = []
    for p_key, items in grouped_open.items():
        p_principal = sum(x.principal_paise for x in items)
        p_repaid = sum(x.repaid_paise for x in items)
        p_out = max(0, p_principal - p_repaid)
        last_dt = max(x.lent_date for x in items)
        people_summaries.append(
            PersonDebtSummary(
                person_key=p_key,
                person_name=canonical_names.get(p_key, items[0].person_name),
                open_count=len(items),
                total_principal_paise=p_principal,
                total_repaid_paise=p_repaid,
                outstanding_paise=p_out,
                last_lent_date=last_dt,
                items=[serialize_loan(x) for x in items],
            )
        )

    people_summaries.sort(
        key=lambda p: (p.outstanding_paise, p.last_lent_date), reverse=True
    )

    open_loans_count = sum(p.open_count for p in people_summaries)

    return LendingOverviewResponse(
        total_outstanding_paise=total_outstanding,
        open_people_count=len(people_summaries),
        open_loans_count=open_loans_count,
        total_collected_paise=total_collected,
        total_principal_lent_paise=total_principal_lent,
        people=people_summaries,
        settled_loans=settled_loans,
        known_people=known_people,
    )


@router.post("", response_model=LoanRead, status_code=status.HTTP_201_CREATED)
def create_loan(
    payload: LoanCreate,
    db: Session = Depends(get_db),
) -> LoanRead:
    display_name, p_key = normalize_person_name(payload.person_name)
    if not display_name:
        raise HTTPException(status_code=400, detail="Person name cannot be empty")

    # Reuse existing display casing if this person already exists
    existing_person = db.scalars(
        select(LoanRecord.person_name).where(LoanRecord.person_key == p_key)
    ).first()
    if existing_person:
        display_name = existing_person

    loan = LoanRecord(
        person_name=display_name,
        person_key=p_key,
        principal_paise=payload.principal_paise,
        repaid_paise=0,
        status="open",
        lent_date=payload.lent_date or today_ist(),
        settled_date=None,
        note=payload.note.strip(),
    )
    db.add(loan)
    db.commit()
    db.refresh(loan)
    return serialize_loan(loan)


@router.post("/{loan_id}/repay", response_model=LoanRead)
def repay_loan(
    loan_id: int,
    payload: LoanRepayRequest,
    db: Session = Depends(get_db),
) -> LoanRead:
    loan = db.get(LoanRecord, loan_id)
    if loan is None:
        raise HTTPException(status_code=404, detail="Loan record not found")

    if payload.settle_in_full:
        loan.repaid_paise = loan.principal_paise
    elif payload.amount_paise is not None:
        loan.repaid_paise = min(loan.principal_paise, loan.repaid_paise + payload.amount_paise)
    else:
        raise HTTPException(
            status_code=400,
            detail="Provide amount_paise or set settle_in_full=true",
        )

    if loan.repaid_paise >= loan.principal_paise:
        loan.repaid_paise = loan.principal_paise
        loan.status = "settled"
        loan.settled_date = payload.settled_date or today_ist()
    else:
        loan.status = "open"
        loan.settled_date = None

    db.commit()
    db.refresh(loan)
    return serialize_loan(loan)


@router.post("/person/{person_key}/settle-all")
def settle_all_for_person(
    person_key: str,
    db: Session = Depends(get_db),
) -> dict[str, int]:
    normalized_key = person_key.strip().casefold()
    open_items = db.scalars(
        select(LoanRecord).where(
            LoanRecord.person_key == normalized_key,
            LoanRecord.status == "open",
        )
    ).all()
    if not open_items:
        raise HTTPException(status_code=404, detail="No open loans found for this person")

    settled_dt = today_ist()
    settled_paise = 0
    for item in open_items:
        settled_paise += max(0, item.principal_paise - item.repaid_paise)
        item.repaid_paise = item.principal_paise
        item.status = "settled"
        item.settled_date = settled_dt

    db.commit()
    return {"settled_count": len(open_items), "settled_paise": settled_paise}


@router.patch("/{loan_id}", response_model=LoanRead)
def update_loan(
    loan_id: int,
    payload: LoanUpdate,
    db: Session = Depends(get_db),
) -> LoanRead:
    loan = db.get(LoanRecord, loan_id)
    if loan is None:
        raise HTTPException(status_code=404, detail="Loan record not found")

    if payload.person_name is not None:
        display_name, p_key = normalize_person_name(payload.person_name)
        if not display_name:
            raise HTTPException(status_code=400, detail="Person name cannot be empty")
        loan.person_name = display_name
        loan.person_key = p_key

    if payload.principal_paise is not None:
        loan.principal_paise = payload.principal_paise
        if loan.repaid_paise > loan.principal_paise:
            loan.repaid_paise = loan.principal_paise

    if payload.repaid_paise is not None:
        if payload.repaid_paise > loan.principal_paise:
            raise HTTPException(
                status_code=400,
                detail="Repaid amount cannot exceed principal lent",
            )
        loan.repaid_paise = payload.repaid_paise

    if payload.lent_date is not None:
        loan.lent_date = payload.lent_date

    if payload.note is not None:
        loan.note = payload.note.strip()

    if payload.status == "open" and loan.repaid_paise >= loan.principal_paise:
        loan.repaid_paise = 0
        loan.status = "open"
        loan.settled_date = None
    elif loan.repaid_paise >= loan.principal_paise or payload.status == "settled":
        loan.repaid_paise = loan.principal_paise
        loan.status = "settled"
        loan.settled_date = loan.settled_date or today_ist()
    else:
        loan.status = "open"
        loan.settled_date = None

    db.commit()
    db.refresh(loan)
    return serialize_loan(loan)


@router.delete("/{loan_id}", response_model=LoanRead)
def delete_loan(
    loan_id: int,
    db: Session = Depends(get_db),
) -> LoanRead:
    loan = db.get(LoanRecord, loan_id)
    if loan is None:
        raise HTTPException(status_code=404, detail="Loan record not found")

    snapshot = serialize_loan(loan)
    db.delete(loan)
    db.commit()
    return snapshot
