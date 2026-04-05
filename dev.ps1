#!/usr/bin/env powershell
Write-Host "--- Start Recording Pipeline ---" -ForegroundColor Cyan

# Load env variables if file exists
if (Test-Path "setup-env.ps1") {
   . .\setup-env.ps1
}

# Dependency Pre-flight Check
Write-Host "Checking for dependencies..." -ForegroundColor Yellow
$missing = @()
# Skip ffmpeg check (now handled by Python's static-ffmpeg)
if (-not (Get-Command bun -ErrorAction SilentlyContinue)) { $missing += "bun" }
if (-not (Get-Command python -ErrorAction SilentlyContinue)) { $missing += "python" }

if ($missing.Count -gt 0) {
    Write-Host "Missing required tools: $($missing -join ', ')" -ForegroundColor Red
    Write-Host "Please install them and add to your PATH." -ForegroundColor Gray
    Read-Host "Press ENT to continue anyway (may fail)..."
} else {
    Write-Host "All core dependencies found." -ForegroundColor Green
    Write-Host "[Note] FFmpeg is provided by Python service automatically." -ForegroundColor Gray
}

# Shutdown old processes
Write-Host "Cleaning up old apps..." -ForegroundColor Yellow
$pname = @("bun", "python", "node")
foreach ($n in $pname) {
    Get-Process $n -ErrorAction SilentlyContinue | Stop-Process -Force
}
Start-Sleep 1

# Start DB
if (Test-Path "packages/db/docker-compose.yml") {
    Write-Host "Starting database..." -ForegroundColor Yellow
    Push-Location packages/db
    docker-compose up -d
    Pop-Location
}

# Start Transcriber
Write-Host "Checking Transcriber dependencies..." -ForegroundColor Yellow
Start-Process powershell -Wait -ArgumentList "-Command", "cd apps/transcriber; pip install -r requirements.txt"

Write-Host "Launching Transcriber window..." -ForegroundColor Yellow
Write-Host "[Note] High accuracy models (medium/large) may take a few minutes to download on first run." -ForegroundColor Cyan
$t_cmd = "cd apps/transcriber; python main.py"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $t_cmd

# Start Frontend and API
Write-Host "Launching App (Turbo)..." -ForegroundColor Yellow
npm run dev

Write-Host "Startup complete." -ForegroundColor Green
Write-Host "URL: http://localhost:3001" -ForegroundColor Cyan
