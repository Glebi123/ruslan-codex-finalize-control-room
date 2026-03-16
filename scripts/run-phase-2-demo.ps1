param(
  [switch]$RunChecks
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$backendHealthUrl = "http://localhost:3020/api/v1/health"
$webUrl = "http://localhost:3000"
$pagesToOpen = @(
  "http://localhost:3000",
  "http://localhost:3000/routing",
  "http://localhost:3000/analytics",
  "http://localhost:3000/audit"
)

function Write-Step([string]$message) {
  Write-Host ""
  Write-Host "==> $message" -ForegroundColor Cyan
}

function Test-HttpReady([string]$url) {
  try {
    $null = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
    return $true
  } catch {
    return $false
  }
}

function Start-WindowedCommand([string]$title, [string]$command) {
  Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$repoRoot'; `$host.UI.RawUI.WindowTitle = '$title'; $command"
  ) | Out-Null
}

function Wait-ForUrl([string]$url, [int]$timeoutSeconds, [string]$name) {
  $deadline = (Get-Date).AddSeconds($timeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-HttpReady $url) {
      Write-Host "$name is ready: $url" -ForegroundColor Green
      return
    }
    Start-Sleep -Seconds 2
  }

  throw "$name did not become ready within $timeoutSeconds seconds: $url"
}

Write-Step "Starting Docker containers"
docker start eco-postgres eco-redis eco-minio | Out-Null

Write-Step "Checking backend"
if (-not (Test-HttpReady $backendHealthUrl)) {
  Start-WindowedCommand "ECO-SERVICE API" "npm --prefix apps/api run start:dev"
  Wait-ForUrl $backendHealthUrl 90 "Backend"
} else {
  Write-Host "Backend already running." -ForegroundColor Yellow
}

Write-Step "Checking web admin"
if (-not (Test-HttpReady $webUrl)) {
  Start-WindowedCommand "ECO-SERVICE Web" "npm run dev"
  Wait-ForUrl $webUrl 90 "Web admin"
} else {
  Write-Host "Web admin already running." -ForegroundColor Yellow
}

Write-Step "Opening demo pages"
foreach ($page in $pagesToOpen) {
  Start-Process $page | Out-Null
}

if ($RunChecks) {
  Write-Step "Running backend phase 2 checks"
  Push-Location $repoRoot
  try {
    npm --prefix apps/api run build
    node apps/api/dist/scripts/test-distribution-flow.js
    node apps/api/dist/scripts/test-chat-flow.js
    node apps/api/dist/scripts/test-admin-flow.js
  } finally {
    Pop-Location
  }
}

Write-Step "Ready"
Write-Host "Backend health: $backendHealthUrl" -ForegroundColor Green
Write-Host "Web admin: $webUrl" -ForegroundColor Green
Write-Host ""
Write-Host "If you want to include backend scripts in the same launch, run:" -ForegroundColor White
Write-Host "  .\scripts\run-phase-2-demo.ps1 -RunChecks" -ForegroundColor Yellow
