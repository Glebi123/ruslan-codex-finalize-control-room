param(
  [switch]$RunChecks,
  [int]$IntervalSeconds = 5
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$logsDir = Join-Path $repoRoot "logs"
$logFile = Join-Path $logsDir "live-status.log"

if (-not (Test-Path $logsDir)) {
  New-Item -ItemType Directory -Path $logsDir | Out-Null
}

if (-not (Test-Path $logFile)) {
  New-Item -ItemType File -Path $logFile | Out-Null
}

try {
  $testStream = [System.IO.File]::Open($logFile, [System.IO.FileMode]::Append, [System.IO.FileAccess]::Write, [System.IO.FileShare]::ReadWrite)
  $testStream.Dispose()
} catch {
  $timestampSuffix = Get-Date -Format "yyyyMMdd-HHmmss"
  $logFile = Join-Path $logsDir "live-status-$timestampSuffix.log"
  New-Item -ItemType File -Path $logFile -Force | Out-Null
}

function Write-LiveLog {
  param([string]$Message)

  $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
  $stream = [System.IO.File]::Open($logFile, [System.IO.FileMode]::Append, [System.IO.FileAccess]::Write, [System.IO.FileShare]::ReadWrite)
  try {
    $writer = New-Object System.IO.StreamWriter($stream, [System.Text.UTF8Encoding]::new($false))
    try {
      $writer.WriteLine("[$timestamp] $Message")
    } finally {
      $writer.Dispose()
    }
  } finally {
    $stream.Dispose()
  }
}

function Test-HttpOk {
  param([string]$Url)

  try {
    Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3 | Out-Null
    return $true
  } catch {
    return $false
  }
}

function Start-LoggedProcess {
  param(
    [string]$Name,
    [string]$Command
  )

  $processLogFile = Join-Path $logsDir "$Name.log"
  $script = @"
Set-Location '$repoRoot'
$Command 2>&1 | Tee-Object -FilePath '$processLogFile' -Append
"@

  Write-LiveLog "Starting $Name... raw log: $processLogFile"
  Start-Process powershell -ArgumentList "-NoExit", "-ExecutionPolicy", "Bypass", "-Command", $script | Out-Null
}

Write-LiveLog "Live log started."
Write-LiveLog "Repository: $repoRoot"

Write-LiveLog "Starting Docker containers if needed..."
docker start eco-postgres eco-redis eco-minio | Out-Null

if (-not (Test-HttpOk "http://localhost:3020/api/v1/health")) {
  Start-LoggedProcess -Name "backend" -Command "npm --prefix apps/api run start:dev"
} else {
  Write-LiveLog "Backend already reachable on http://localhost:3020/api/v1/health"
}

if (-not (Test-HttpOk "http://localhost:3000")) {
  Start-LoggedProcess -Name "web" -Command "npm run dev"
} else {
  Write-LiveLog "Web already reachable on http://localhost:3000"
}

Write-LiveLog "Waiting for backend health..."
while (-not (Test-HttpOk "http://localhost:3020/api/v1/health")) {
  Start-Sleep -Seconds 2
}
Write-LiveLog "Backend is reachable."

Write-LiveLog "Waiting for web app..."
while (-not (Test-HttpOk "http://localhost:3000")) {
  Start-Sleep -Seconds 2
}
Write-LiveLog "Web is reachable."

if ($RunChecks) {
  $checkCommands = @(
    "npm --prefix apps/api run build",
    "node apps/api/dist/scripts/test-distribution-flow.js",
    "node apps/api/dist/scripts/test-chat-flow.js",
    "node apps/api/dist/scripts/test-admin-flow.js",
    "node apps/api/dist/scripts/test-whatsapp-qualifier-flow.js",
    "node apps/api/dist/scripts/test-whatsapp-bridge-flow.js",
    "node apps/api/dist/scripts/test-telephony-flow.js",
    "node apps/api/dist/scripts/test-telephony-webhook-flow.js"
  )

  foreach ($command in $checkCommands) {
    Write-LiveLog "Running check: $command"

    try {
      & powershell -NoProfile -ExecutionPolicy Bypass -Command "Set-Location '$repoRoot'; $command" 2>&1 |
        Tee-Object -FilePath $logFile -Append | Out-Null
      Write-LiveLog "Check completed: $command"
    } catch {
      Write-LiveLog "Check failed: $command"
      Write-LiveLog $_.Exception.Message
    }
  }
}

Write-LiveLog "Ready."
Write-LiveLog "Backend health: http://localhost:3020/api/v1/health"
Write-LiveLog "Web admin: http://localhost:3000"
Write-LiveLog "Live monitoring started. Press Ctrl+C to stop this monitor."

while ($true) {
  $backendOk = Test-HttpOk "http://localhost:3020/api/v1/health"
  $webOk = Test-HttpOk "http://localhost:3000"

  Write-LiveLog "Heartbeat | backend=$backendOk | web=$webOk"
  Start-Sleep -Seconds $IntervalSeconds
}
