param(
  [switch]$StopDocker
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$runtimeDir = Join-Path $repoRoot ".runtime"
$pidFile = Join-Path $runtimeDir "ready-processes.json"
$servicePorts = @(3020, 3000, 8081)
$projectProcessPatterns = @(
  "npm --prefix apps/api run start:dev",
  "npm run dev",
  "npm run mobile:web",
  "concurrently",
  "nodemon",
  "tsc -p tsconfig.build.json --watch",
  "next dev --webpack",
  "expo start --web"
)

function Get-ListeningPidsByPort([int]$port) {
  $pids = @()

  try {
    $connections = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction Stop
    if ($connections) {
      $pids += $connections | Select-Object -ExpandProperty OwningProcess -Unique
    }
  } catch {
    # Ignore and fallback to netstat.
  }

  if (-not $pids -or $pids.Count -eq 0) {
    $lines = netstat -ano -p tcp | Select-String -Pattern "LISTENING"
    foreach ($line in $lines) {
      $text = $line.ToString()
      if ($text -match "^\s*TCP\s+\S+:(\d+)\s+\S+\s+LISTENING\s+(\d+)\s*$") {
        if ([int]$Matches[1] -eq $port) {
          $pids += [int]$Matches[2]
        }
      }
    }
  }

  $pids = $pids | Where-Object { $_ -and $_ -gt 0 } | Sort-Object -Unique
  return ,$pids
}

function Get-ProcessCommandLine([int]$processId) {
  try {
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId = $processId" -ErrorAction Stop
    return [string]$proc.CommandLine
  } catch {
    return ""
  }
}

function Is-ProjectProcess([int]$processId) {
  $commandLine = Get-ProcessCommandLine -processId $processId
  if ($commandLine -and ($commandLine -like "*$repoRoot*" -or $commandLine -match "ruslan-codex-finalize-control-room")) {
    return $true
  }

  $processName = ""
  try {
    $processName = (Get-Process -Id $processId -ErrorAction Stop).ProcessName
  } catch {
    return $false
  }

  if (
    ($processName -in @("node", "npm", "npx", "powershell", "pwsh")) -and
    ($commandLine -match "next dev|expo start|nodemon|dist[/\\]main\.js")
  ) {
    return $true
  }

  return $false
}

function Stop-ProcessTree([int]$processId) {
  try {
    taskkill /PID $processId /T /F *> $null
    if ($LASTEXITCODE -ne 0) {
      Write-Host "PID $processId is already stopped or unavailable." -ForegroundColor Yellow
      return
    }

    Write-Host "Stopped PID $processId" -ForegroundColor Green
  } catch {
    Write-Host "PID $processId is already stopped or unavailable." -ForegroundColor Yellow
  }
}

function Get-ProjectBackgroundProcessIds {
  $ids = @()
  $escapedRepoRoot = [Regex]::Escape($repoRoot)

  $candidates = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    $_.CommandLine -and $_.CommandLine -match $escapedRepoRoot
  }

  foreach ($proc in $candidates) {
    $cmd = [string]$proc.CommandLine
    foreach ($pattern in $projectProcessPatterns) {
      if ($cmd -match [Regex]::Escape($pattern)) {
        if ($proc.ProcessId -ne $PID) {
          $ids += [int]$proc.ProcessId
        }
        break
      }
    }
  }

  return ,($ids | Sort-Object -Unique)
}

if (Test-Path $pidFile) {
  $raw = Get-Content -Path $pidFile -Raw
  if ($raw.Trim().Length -gt 0) {
    $items = $raw | ConvertFrom-Json
    if ($items -isnot [System.Array]) {
      $items = @($items)
    }

    foreach ($item in $items) {
      if ($null -ne $item.pid) {
        Stop-ProcessTree -processId ([int]$item.pid)
      }
    }
  }

  Remove-Item -Path $pidFile -Force -ErrorAction SilentlyContinue
} else {
  Write-Host "PID file not found. Running additional cleanup by ports..." -ForegroundColor Yellow
}

foreach ($port in $servicePorts) {
  $pids = Get-ListeningPidsByPort -port $port
  foreach ($foundPid in $pids) {
    if (Is-ProjectProcess -processId $foundPid) {
      Stop-ProcessTree -processId $foundPid
    }
  }
}

$backgroundPids = Get-ProjectBackgroundProcessIds
foreach ($backgroundPid in $backgroundPids) {
  Stop-ProcessTree -processId $backgroundPid
}

if ($StopDocker) {
  docker stop eco-minio eco-redis eco-postgres | Out-Null
  Write-Host "Docker containers stopped." -ForegroundColor Green
}

Write-Host "Done." -ForegroundColor Green
