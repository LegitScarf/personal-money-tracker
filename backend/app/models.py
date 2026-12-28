from __future__ import annotations

import json
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .config import (
    DEFAULT_BUDGET_MODE,
    DEFAULT_FOOD_TRAVEL_PAISE,
    DEFAULT_NET_POOL_PAISE,
    DEFAULT_QUICK_PRESETS,
    now_ist,
)
from .database import Base


class UserSettings(Base):
    __tablename__ = "user_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    net_pool_paise: Mapped[int] = mapped_column(Integer, nullable=False, default=DEFAULT_NET_POOL_PAISE)
    food_travel_budget_paise: Mapped[int] = mapped_column(
        Integer, nullable=False, default=DEFAULT_FOOD_TRAVEL_PAISE
    )
    use_fixed_30_days: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    budget_mode: Mapped[str] = mapped_column(
        String(24), nullable=False, default=DEFAULT_BUDGET_MODE
    )
    daily_cap_paise: Mapped[int | None] = mapped_column(Integer, nullable=True, default=None)
    default_theme: Mapped[str] = mapped_column(String(24), nullable=False, default="dusk")
    quick_presets_json: Mapped[str] = mapped_column(
        Text, nullable=False, default=lambda: json.dumps(DEFAULT_QUICK_PRESETS)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=now_ist, onupdate=now_ist
    )


class BudgetCycle(Base):
    __tablename__ = "budget_cycles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    month_key: Mapped[str] = mapped_column(String(7), unique=True, index=True, nullable=False)
    label: Mapped[str] = mapped_column(String(40), nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    nominal_days: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    net_pool_paise: Mapped[int] = mapped_column(Integer, nullable=False, default=DEFAULT_NET_POOL_PAISE)
    food_travel_budget_paise: Mapped[int] = mapped_column(
        Integer, nullable=False, default=DEFAULT_FOOD_TRAVEL_PAISE
    )
    budget_mode: Mapped[str] = mapped_column(
        String(24), nullable=False, default=DEFAULT_BUDGET_MODE
    )
    daily_cap_paise: Mapped[int | None] = mapped_column(Integer, nullable=True, default=None)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="active")
    is_sample: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now_ist)

    transactions: Mapped[list["Transaction"]] = relationship(
        "Transaction",
        back_populates="cycle",
        cascade="all, delete-orphan",
        order_by="desc(Transaction.spent_date), desc(Transaction.id)",
    )
    incomes: Mapped[list["AdditionalIncome"]] = relationship(
        "AdditionalIncome",
        back_populates="cycle",
        cascade="all, delete-orphan",
        order_by="desc(AdditionalIncome.received_date), desc(AdditionalIncome.id)",
    )


class Transaction(Base):
    __tablename__ = "transactions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    cycle_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("budget_cycles.id", ondelete="CASCADE"), index=True, nullable=False
    )
    pool: Mapped[str] = mapped_column(String(16), index=True, nullable=False, default="food_travel")
    category: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    amount_paise: Mapped[int] = mapped_column(Integer, nullable=False)
    spent_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    note: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    is_sample: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now_ist)

    cycle: Mapped[BudgetCycle] = relationship("BudgetCycle", back_populates="transactions")


class AdditionalIncome(Base):
    __tablename__ = "additional_incomes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    cycle_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("budget_cycles.id", ondelete="CASCADE"), index=True, nullable=False
    )
    pool: Mapped[str] = mapped_column(String(16), index=True, nullable=False, default="food_travel")
    source: Mapped[str] = mapped_column(String(48), nullable=False, default="Other income")
    amount_paise: Mapped[int] = mapped_column(Integer, nullable=False)
    received_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    note: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now_ist)

    cycle: Mapped[BudgetCycle] = relationship("BudgetCycle", back_populates="incomes")


class LoanRecord(Base):
    __tablename__ = "loan_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    person_name: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    person_key: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    principal_paise: Mapped[int] = mapped_column(Integer, nullable=False)
    repaid_paise: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(String(16), index=True, nullable=False, default="open")
    lent_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    settled_date: Mapped[date | None] = mapped_column(Date, nullable=True, default=None)
    note: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now_ist)
