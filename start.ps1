# Launch Personal Money Tracker (FastAPI in .venv + built SPA or Vite dev server)
param(
    [switch]$Dev
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $RepoRoot

$env:PYTHONPATH = Join-Path $RepoRoot "backend"

if ($Dev) {
    Write-Host "Starting FastAPI backend on http://127.0.0.1:8000 and Vite dev server on http://127.0.0.1:5173 ..."
    Start-Process -FilePath ".\.venv\Scripts\python.exe" -ArgumentList "-m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000" -WorkingDirectory (Join-Path $RepoRoot "backend")
    Set-Location (Join-Path $RepoRoot "frontend")
    npm run dev
} else {
    if (-not (Test-Path ".\frontend\dist\index.html")) {
        Write-Host "Building frontend production bundle..."
        Push-Location ".\frontend"
        npm run build
        Pop-Location
    }
    Write-Host "Starting Personal Money Tracker at http://127.0.0.1:8000 ..."
    & ".\.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000
}
