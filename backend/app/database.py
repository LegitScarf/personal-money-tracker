from __future__ import annotations

from collections.abc import Generator

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import DATABASE_URL

is_sqlite = DATABASE_URL.startswith("sqlite")
connect_args = {"check_same_thread": False} if is_sqlite else {}
engine_kwargs: dict = {
    "connect_args": connect_args,
    "pool_pre_ping": True,
    "future": True,
}
if not is_sqlite:
    engine_kwargs["pool_recycle"] = 300

engine = create_engine(DATABASE_URL, **engine_kwargs)

if is_sqlite:
    @event.listens_for(engine, "connect")
    def _enable_sqlite_fks(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


_db_bootstrapped = False


def _apply_schema_migrations() -> None:
    """Idempotently add newer columns to existing SQLite or PostgreSQL tables."""
    with engine.begin() as conn:
        if is_sqlite:
            us_cols = {
                row[1] for row in conn.execute(text("PRAGMA table_info(user_settings)")).fetchall()
            }
            if "budget_mode" not in us_cols:
                conn.execute(
                    text(
                        "ALTER TABLE user_settings ADD COLUMN budget_mode VARCHAR(24) "
                        "NOT NULL DEFAULT 'weekly_carry_forward'"
                    )
                )
            bc_cols = {
                row[1] for row in conn.execute(text("PRAGMA table_info(budget_cycles)")).fetchall()
            }
            if "budget_mode" not in bc_cols:
                conn.execute(
                    text(
                        "ALTER TABLE budget_cycles ADD COLUMN budget_mode VARCHAR(24) "
                        "NOT NULL DEFAULT 'monthly_rolling'"
                    )
                )
        else:
            conn.execute(
                text(
                    "ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS "
                    "budget_mode VARCHAR(24) NOT NULL DEFAULT 'weekly_carry_forward'"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE budget_cycles ADD COLUMN IF NOT EXISTS "
                    "budget_mode VARCHAR(24) NOT NULL DEFAULT 'monthly_rolling'"
                )
            )


def ensure_db_bootstrapped() -> None:
    global _db_bootstrapped
    if _db_bootstrapped:
        return
    from . import models  # noqa: F401
    from .services.cycles import ensure_current_cycle, get_or_create_settings

    Base.metadata.create_all(bind=engine)
    _apply_schema_migrations()
    with SessionLocal() as db:
        get_or_create_settings(db)
        ensure_current_cycle(db)
    _db_bootstrapped = True


def get_db() -> Generator[Session, None, None]:
    ensure_db_bootstrapped()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
