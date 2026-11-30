from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import FRONTEND_DIST_DIR, today_ist
from .database import ensure_db_bootstrapped
from .routers import auth, cycles, dashboard, incomes, loans, settings, transactions
from .security import require_auth


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_db_bootstrapped()
    yield


app = FastAPI(
    title="Personal Money Tracker API",
    version="1.2.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

protected = [Depends(require_auth)]
app.include_router(auth.router)
app.include_router(dashboard.router, dependencies=protected)
app.include_router(transactions.router, dependencies=protected)
app.include_router(incomes.router, dependencies=protected)
app.include_router(loans.router, dependencies=protected)
app.include_router(cycles.router, dependencies=protected)
app.include_router(settings.router, dependencies=protected)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "today_ist": today_ist().isoformat()}


if FRONTEND_DIST_DIR.exists():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")
        candidate = FRONTEND_DIST_DIR / full_path
        if full_path and candidate.is_file():
            headers = {}
            if candidate.name in ("sw.js", "manifest.webmanifest"):
                headers["Cache-Control"] = "no-cache"
            return FileResponse(str(candidate), headers=headers)
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))
