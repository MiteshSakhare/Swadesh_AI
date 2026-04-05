#!/usr/bin/env powershell
<#
.SYNOPSIS
    Setup environment variables for local development
.DESCRIPTION
    Sets up all required environment variables for running the application locally
.EXAMPLE
    . .\setup-env.ps1
#>

Write-Host "Setting up environment variables..." -ForegroundColor Cyan

# Windows: Set environment variables for this session
$env:DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/recording_transcription"
$env:TRANSCRIBER_URL = "http://localhost:8000"
$env:PORT = "3000"
$env:BUCKET_PATH = "./bucket"
$env:CORS_ORIGIN = "http://localhost:3001"
$env:NODE_ENV = "development"
$env:NEXT_PUBLIC_API_URL = "http://localhost:3000"
$env:WHISPER_MODEL = "small"
$env:WHISPER_DEVICE = "cpu"
$env:WHISPER_COMPUTE_TYPE = "int8"

# Add Bun to PATH
$env:Path = "C:\Users\mites\.bun\bin;" + $env:Path

Write-Host "Environment variables set" -ForegroundColor Green
Write-Host ""
Write-Host "Variables configured:" -ForegroundColor Yellow
Write-Host "  DATABASE_URL: $env:DATABASE_URL"
Write-Host "  PORT: $env:PORT"
Write-Host "  TRANSCRIBER_URL: $env:TRANSCRIBER_URL"
Write-Host "  NODE_ENV: $env:NODE_ENV"
Write-Host ""
Write-Host "Ready to run services!" -ForegroundColor Green
