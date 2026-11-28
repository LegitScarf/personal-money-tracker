from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app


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


def test_access_lock_enforces_cookie_auth(monkeypatch) -> None:
    monkeypatch.setenv("TRACKER_ACCESS_PASSCODE", "test-secret-pin-4321")
    monkeypatch.setenv("TRACKER_SESSION_SECRET", "a" * 64)

    client = _build_client()
    try:
        # 1. Public health and auth status work while locked
        st = client.get("/api/auth/status").json()
        assert st == {"lock_enabled": True, "authenticated": False}
        assert client.get("/api/health").status_code == 200

        # 2. Protected routes return 401 before unlock
        assert client.get("/api/dashboard").status_code == 401
        assert client.get("/api/transactions").status_code == 401
        assert client.get("/api/settings").status_code == 401

        # 3. Wrong passcode rejected
        wrong = client.post("/api/auth/unlock", json={"passcode": "wrong-pin"})
        assert wrong.status_code == 401

        # 4. Correct passcode sets HttpOnly session cookie and unlocks API
        ok = client.post("/api/auth/unlock", json={"passcode": "test-secret-pin-4321"})
        assert ok.status_code == 200
        assert ok.json()["authenticated"] is True
        assert "tracker_session" in ok.cookies

        dash = client.get("/api/dashboard")
        assert dash.status_code == 200
        assert dash.json()["cycle"]["net_pool_paise"] == 1_000_000

        # 5. Lock endpoint revokes session
        lock_res = client.post("/api/auth/lock")
        assert lock_res.status_code == 200
        assert lock_res.json()["authenticated"] is False
        assert client.get("/api/dashboard").status_code == 401
    finally:
        app.dependency_overrides.clear()
