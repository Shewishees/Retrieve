$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
Write-Host "Starting PHM-DataWiki (hot-reload) on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
if (Get-Command uv -ErrorAction SilentlyContinue) {
    uv run --python 3.12 uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload --reload-dir app
} else {
    .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload --reload-dir app
}
