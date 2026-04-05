#!/usr/bin/env powershell
Write-Host "Starting Transcription App Services..." -ForegroundColor Cyan
Write-Host ""

# Load environment
Write-Host "1. Loading environment..." -ForegroundColor Yellow
. .\setup-env.ps1

# Kill old processes
Write-Host "2. Cleaning old processes..." -ForegroundColor Yellow
taskkill /F /IM bun.exe /IM python.exe /IM node.exe 2>$null
Start-Sleep 1

# Start Database
Write-Host "3. Starting database..." -ForegroundColor Yellow
Push-Location packages/db
docker-compose up -d 2>$null
Pop-Location
Start-Sleep 2

# Start Transcriber
Write-Host "4. Starting Transcriber..." -ForegroundColor Yellow
$tb = {
    cd apps/transcriber
    python main.py
}
Start-Job -Name Transcriber -ScriptBlock $tb | Out-Null
Start-Sleep 3

# Start Server
Write-Host "5. Starting API Server..." -ForegroundColor Yellow
$sb = {
    $env:Path = 'C:\Users\mites\.bun\bin;' + $env:Path
    $env:DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/recording_transcription'
    $env:PORT = '3000'
    cd apps/server
    bun src/index.ts
}
Start-Job -Name Server -ScriptBlock $sb | Out-Null
Start-Sleep 2

# Start Web
Write-Host "6. Starting Web App..." -ForegroundColor Yellow
$wb = {
    $env:NEXT_PUBLIC_API_URL = 'http://localhost:3000'
    cd apps/web
    npm run dev
}
Start-Job -Name Web -ScriptBlock $wb | Out-Null
Start-Sleep 3

Write-Host ""
Write-Host "All services running!" -ForegroundColor Green
Write-Host ""
Write-Host "Open: http://localhost:3001" -ForegroundColor Cyan
Write-Host ""
Write-Host "Running jobs:" -ForegroundColor Yellow
Get-Job

Write-Host ""
Write-Host "To stop: Stop-Job *" -ForegroundColor Gray
Write-Host "To view logs: Get-Job Server | Receive-Job -Keep" -ForegroundColor Gray
