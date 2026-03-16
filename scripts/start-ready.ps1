param(
  [switch]$WithMobile,
  [switch]$NoBrowser,
  [switch]$SkipDependencyInstall
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$runtimeDir = Join-Path $repoRoot ".runtime"
$logDir = Join-Path $repoRoot "logs"
$pidFile = Join-Path $runtimeDir "ready-processes.json"

$backendHealthUrl = "http://localhost:3020/api/v1/health"
$webUrl = "http://localhost:3000"
$mobileUrl = "http://localhost:8081"
$requiredNodeVersion = [Version]"20.19.4"
$requiredDbTables = @(
  "orders",
  "audit_logs",
  "auth_otp_codes",
  "device_tokens",
  "document_templates",
  "specialist_phone_whitelist"
)

function Write-Step([string]$message) {
  Write-Host $message -ForegroundColor Cyan
}

function Ensure-Directory([string]$path) {
  if (-not (Test-Path $path)) {
    New-Item -ItemType Directory -Path $path | Out-Null
  }
}

function Ensure-CommandExists([string]$name, [string]$hint) {
  if (-not (Get-Command $name -ErrorAction SilentlyContinue)) {
    throw "Command '$name' not found. $hint"
  }
}

function Ensure-NodeVersion {
  $nodeRaw = (& node -v).Trim()

  try {
    $actualVersion = [Version]($nodeRaw.TrimStart("v"))
    if ($actualVersion -lt $requiredNodeVersion) {
      Write-Warning "Node.js $nodeRaw detected. Recommended >= v$requiredNodeVersion for stable local run."
      Write-Host "Tip: nvm use 20.19.4" -ForegroundColor Yellow
    }
  } catch {
    Write-Warning "Unable to parse Node.js version '$nodeRaw'."
  }
}

function Test-HttpReady([string]$url) {
  try {
    $null = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 4
    return $true
  } catch {
    return $false
  }
}

function Wait-ForUrl(
  [string]$url,
  [string]$name,
  [int]$timeoutSeconds = 120,
  [string]$logPath = ""
) {
  $deadline = (Get-Date).AddSeconds($timeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-HttpReady $url) {
      Write-Host "$name is ready: $url" -ForegroundColor Green
      return
    }
    Start-Sleep -Seconds 2
  }

  if ($logPath -and (Test-Path $logPath)) {
    Write-Host "Last log lines from ${logPath}:" -ForegroundColor Yellow
    try {
      Get-Content -Path $logPath -Tail 40 | ForEach-Object { Write-Host $_ }
    } catch {
      Write-Host "Unable to read log file: $logPath" -ForegroundColor Yellow
    }
  }

  throw "$name did not start in $timeoutSeconds seconds ($url)."
}

function Get-TrackedProcessesFromFile {
  if (-not (Test-Path $pidFile)) {
    return @()
  }

  $raw = Get-Content -Path $pidFile -Raw -ErrorAction SilentlyContinue
  if (-not $raw -or $raw.Trim().Length -eq 0) {
    return @()
  }

  try {
    $items = $raw | ConvertFrom-Json
    if ($items -isnot [System.Array]) {
      $items = @($items)
    }
    return $items
  } catch {
    return @()
  }
}

function Test-ProcessAlive([int]$processId) {
  try {
    $null = Get-Process -Id $processId -ErrorAction Stop
    return $true
  } catch {
    return $false
  }
}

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

function Is-ProbablyProjectProcess([int]$processId) {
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

function Stop-ProcessTreeByPid([int]$processId) {
  try {
    taskkill /PID $processId /T /F | Out-Null
    Write-Host "Stopped stale process on occupied port (PID $processId)." -ForegroundColor Yellow
  } catch {
    Write-Host "Could not stop PID $processId automatically." -ForegroundColor Yellow
  }
}

function Ensure-PortReady(
  [string]$serviceName,
  [int]$port,
  [string]$healthUrl
) {
  if (Test-HttpReady $healthUrl) {
    Write-Host "$serviceName already running on $port." -ForegroundColor Yellow
    return
  }

  $pids = Get-ListeningPidsByPort -port $port
  if (-not $pids -or $pids.Count -eq 0) {
    return
  }

  Write-Warning "Port $port is occupied while $serviceName health endpoint is unavailable."
  foreach ($foundPid in $pids) {
    if (Is-ProbablyProjectProcess -processId $foundPid) {
      Stop-ProcessTreeByPid -processId $foundPid
      continue
    }

    $commandLine = Get-ProcessCommandLine -processId $foundPid
    throw "Port $port is occupied by PID $foundPid. Command line: $commandLine`nClose this process and rerun demo:start."
  }

  Start-Sleep -Seconds 1
  $leftover = Get-ListeningPidsByPort -port $port
  if ($leftover.Count -gt 0 -and -not (Test-HttpReady $healthUrl)) {
    throw "Port $port is still busy after cleanup (PID: $($leftover -join ', '))."
  }
}

function Get-ProcessIdForServicePort([int]$port) {
  $pids = Get-ListeningPidsByPort -port $port
  if (-not $pids -or $pids.Count -eq 0) {
    return $null
  }

  $projectPid = $pids | Where-Object { Is-ProbablyProjectProcess -processId $_ } | Select-Object -First 1
  if ($projectPid) {
    return [int]$projectPid
  }

  return [int]($pids | Select-Object -First 1)
}

function Ensure-Dependencies {
  if ($SkipDependencyInstall) {
    Write-Host "Skipping dependency installation by flag." -ForegroundColor Yellow
    return
  }

  $rootModules = Join-Path $repoRoot "node_modules"
  $apiModules = Join-Path $repoRoot "apps\api\node_modules"
  $mobileModules = Join-Path $repoRoot "apps\mobile\node_modules"

  $needsRoot = -not (Test-Path $rootModules)
  $needsApi = -not (Test-Path $apiModules)
  $needsMobile = $WithMobile -and -not (Test-Path $mobileModules)

  if (-not ($needsRoot -or $needsApi -or $needsMobile)) {
    return
  }

  Write-Step "Installing missing dependencies..."
  Push-Location $repoRoot
  try {
    if ($needsRoot) {
      Write-Host "Running npm ci (root)..." -ForegroundColor DarkCyan
      npm ci
    }

    if ($needsApi) {
      Write-Host "Running npm --prefix apps/api ci..." -ForegroundColor DarkCyan
      npm --prefix apps/api ci
    }

    if ($needsMobile) {
      Write-Host "Running npm --prefix apps/mobile ci..." -ForegroundColor DarkCyan
      npm --prefix apps/mobile ci
    }
  } finally {
    Pop-Location
  }
}

function Ensure-DockerDaemon {
  try {
    docker version | Out-Null
  } catch {
    throw "Docker daemon is unavailable. Start Docker Desktop and rerun."
  }
}

function Test-ContainerExists([string]$name) {
  $names = docker ps -a --format "{{.Names}}" 2>$null
  return $names -contains $name
}

function Ensure-DockerContainer([string]$name, [scriptblock]$createScript) {
  if (-not (Test-ContainerExists -name $name)) {
    Write-Step "Container '$name' not found. Creating..."
    & $createScript
  }

  docker start $name | Out-Null
}

function Wait-Until(
  [string]$name,
  [scriptblock]$condition,
  [int]$timeoutSeconds = 60
) {
  $deadline = (Get-Date).AddSeconds($timeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if (& $condition) {
      Write-Host "$name is ready." -ForegroundColor Green
      return
    }
    Start-Sleep -Seconds 2
  }

  throw "$name is not ready after $timeoutSeconds seconds."
}

function Test-DbTableExists([string]$tableName) {
  $query = "select to_regclass('public.$tableName') is not null;"
  $raw = docker exec eco-postgres psql -U postgres -d eco_service -tAc $query 2>$null
  if ($LASTEXITCODE -ne 0) {
    return $false
  }

  return ($raw.Trim() -eq "t")
}

function Get-MissingDbTables {
  $missing = @()
  foreach ($tableName in $requiredDbTables) {
    if (-not (Test-DbTableExists -tableName $tableName)) {
      $missing += $tableName
    }
  }

  return ,$missing
}

function Apply-DbInitScripts {
  $dbInitDir = Join-Path $repoRoot "db\init"
  if (-not (Test-Path $dbInitDir)) {
    throw "DB init directory not found: $dbInitDir"
  }

  $sqlFiles = Get-ChildItem -Path (Join-Path $dbInitDir "*.sql") | Sort-Object Name
  if ($sqlFiles.Count -eq 0) {
    throw "No SQL files found in $dbInitDir"
  }

  $dbLog = Join-Path $logDir "db-init.log"
  if (Test-Path $dbLog) {
    Remove-Item $dbLog -Force -ErrorAction SilentlyContinue
  }

  Write-Step "Applying SQL init scripts to postgres..."
  docker cp "$dbInitDir\." eco-postgres:/tmp/init | Out-Null

  foreach ($file in $sqlFiles) {
    Write-Host "  -> $($file.Name)" -ForegroundColor DarkGray
    docker exec eco-postgres psql -U postgres -d eco_service -f "/tmp/init/$($file.Name)" 2>&1 |
      Tee-Object -FilePath $dbLog -Append | Out-Null

    if ($LASTEXITCODE -ne 0) {
      throw "DB script failed: $($file.Name). See $dbLog"
    }
  }
}

function Start-HiddenShellProcess(
  [string]$name,
  [string]$workingDirectory,
  [string]$command,
  [string]$logFile
) {
  $wd = $workingDirectory.Replace("'", "''")
  $cmd = $command.Replace("'", "''")
  $log = $logFile.Replace("'", "''")

  $script = "Set-Location '$wd'; `$ErrorActionPreference='Stop'; $cmd *>> '$log'"
  $process = Start-Process -FilePath "powershell.exe" -ArgumentList @(
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-Command",
    $script
  ) -WindowStyle Hidden -PassThru

  Write-Host "Started $name (PID: $($process.Id))" -ForegroundColor Cyan
  return $process
}

Ensure-Directory $runtimeDir
Ensure-Directory $logDir

Ensure-CommandExists -name "node" -hint "Install Node.js or run nvm use 20.19.4."
Ensure-CommandExists -name "npm" -hint "Install npm (ships with Node.js)."
Ensure-CommandExists -name "docker" -hint "Install Docker Desktop and ensure docker is available in PATH."

Ensure-NodeVersion
Ensure-Dependencies
Ensure-DockerDaemon

Write-Step "Ensuring Docker infrastructure..."
Ensure-DockerContainer -name "eco-postgres" -createScript {
  docker run -d --name eco-postgres `
    -e POSTGRES_USER=postgres `
    -e POSTGRES_PASSWORD=postgres `
    -e POSTGRES_DB=eco_service `
    -p 5432:5432 `
    postgres:16 | Out-Null
}

Ensure-DockerContainer -name "eco-redis" -createScript {
  docker run -d --name eco-redis -p 6380:6379 redis:7-alpine | Out-Null
}

Ensure-DockerContainer -name "eco-minio" -createScript {
  docker run -d --name eco-minio `
    -p 9000:9000 `
    -p 9001:9001 `
    -e MINIO_ROOT_USER=minioadmin `
    -e MINIO_ROOT_PASSWORD=minioadmin `
    minio/minio server /data --console-address ":9001" | Out-Null
}

Write-Step "Waiting for infrastructure readiness..."
Wait-Until -name "Postgres" -timeoutSeconds 80 -condition {
  docker exec eco-postgres pg_isready -U postgres -d eco_service 2>$null | Out-Null
  return ($LASTEXITCODE -eq 0)
}

Wait-Until -name "Redis" -timeoutSeconds 50 -condition {
  $pong = docker exec eco-redis redis-cli ping 2>$null
  return ($LASTEXITCODE -eq 0 -and ($pong -match "PONG"))
}

Wait-Until -name "MinIO" -timeoutSeconds 50 -condition {
  return (Test-HttpReady "http://localhost:9000/minio/health/live")
}

$missingTables = Get-MissingDbTables
if ($missingTables.Count -gt 0) {
  Write-Host "Database schema is incomplete. Missing: $($missingTables -join ', ')" -ForegroundColor Yellow
  Apply-DbInitScripts
  $missingAfterInit = Get-MissingDbTables
  if ($missingAfterInit.Count -gt 0) {
    throw "Database is still incomplete after init. Missing: $($missingAfterInit -join ', ')"
  }
  Write-Host "Database schema is ready." -ForegroundColor Green
} else {
  Write-Host "Database schema is ready." -ForegroundColor Green
}

Ensure-PortReady -serviceName "API" -port 3020 -healthUrl $backendHealthUrl
Ensure-PortReady -serviceName "WEB" -port 3000 -healthUrl $webUrl
if ($WithMobile) {
  Ensure-PortReady -serviceName "MOBILE-WEB" -port 8081 -healthUrl $mobileUrl
}

$startedProcesses = @()
$backendLog = Join-Path $logDir "backend-ready.log"
$webLog = Join-Path $logDir "web-ready.log"
$mobileLog = Join-Path $logDir "mobile-ready.log"

if (-not (Test-HttpReady $backendHealthUrl)) {
  if (Test-Path $backendLog) {
    Remove-Item -Path $backendLog -Force -ErrorAction SilentlyContinue
  }
  $proc = Start-HiddenShellProcess `
    -name "API" `
    -workingDirectory $repoRoot `
    -command "npm --prefix apps/api run start:dev" `
    -logFile $backendLog

  $startedProcesses += [PSCustomObject]@{
    name = "api"
    pid = $proc.Id
    log = $backendLog
    healthUrl = $backendHealthUrl
  }
} else {
  Write-Host "API already running." -ForegroundColor Yellow
  $existingPid = Get-ProcessIdForServicePort -port 3020
  if ($existingPid) {
    $startedProcesses += [PSCustomObject]@{
      name = "api"
      pid = $existingPid
      log = $backendLog
      healthUrl = $backendHealthUrl
    }
  }
}

if (-not (Test-HttpReady $webUrl)) {
  if (Test-Path $webLog) {
    Remove-Item -Path $webLog -Force -ErrorAction SilentlyContinue
  }
  $proc = Start-HiddenShellProcess `
    -name "WEB" `
    -workingDirectory $repoRoot `
    -command "npm run dev" `
    -logFile $webLog

  $startedProcesses += [PSCustomObject]@{
    name = "web"
    pid = $proc.Id
    log = $webLog
    healthUrl = $webUrl
  }
} else {
  Write-Host "WEB (3000) already running." -ForegroundColor Yellow
  $existingPid = Get-ProcessIdForServicePort -port 3000
  if ($existingPid) {
    $startedProcesses += [PSCustomObject]@{
      name = "web"
      pid = $existingPid
      log = $webLog
      healthUrl = $webUrl
    }
  }
}

if ($WithMobile -and -not (Test-HttpReady $mobileUrl)) {
  if (Test-Path $mobileLog) {
    Remove-Item -Path $mobileLog -Force -ErrorAction SilentlyContinue
  }
  $proc = Start-HiddenShellProcess `
    -name "MOBILE-WEB" `
    -workingDirectory $repoRoot `
    -command "npm run mobile:web" `
    -logFile $mobileLog

  $startedProcesses += [PSCustomObject]@{
    name = "mobile-web"
    pid = $proc.Id
    log = $mobileLog
    healthUrl = $mobileUrl
  }
} elseif ($WithMobile) {
  Write-Host "MOBILE-WEB (8081) already running." -ForegroundColor Yellow
  $existingPid = Get-ProcessIdForServicePort -port 8081
  if ($existingPid) {
    $startedProcesses += [PSCustomObject]@{
      name = "mobile-web"
      pid = $existingPid
      log = $mobileLog
      healthUrl = $mobileUrl
    }
  }
}

Write-Host "Checking service readiness..." -ForegroundColor Cyan
Wait-ForUrl -url $backendHealthUrl -name "API" -timeoutSeconds 240 -logPath $backendLog
Wait-ForUrl -url $webUrl -name "WEB" -timeoutSeconds 180 -logPath $webLog

if ($WithMobile) {
  Wait-ForUrl -url $mobileUrl -name "MOBILE-WEB" -timeoutSeconds 180 -logPath $mobileLog
}

$resolvedServiceProcesses = @()

$apiListenerPid = Get-ProcessIdForServicePort -port 3020
if ($apiListenerPid) {
  $resolvedServiceProcesses += [PSCustomObject]@{
    name = "api"
    pid = $apiListenerPid
    log = $backendLog
    healthUrl = $backendHealthUrl
  }
}

$webListenerPid = Get-ProcessIdForServicePort -port 3000
if ($webListenerPid) {
  $resolvedServiceProcesses += [PSCustomObject]@{
    name = "web"
    pid = $webListenerPid
    log = $webLog
    healthUrl = $webUrl
  }
}

if ($WithMobile) {
  $mobileListenerPid = Get-ProcessIdForServicePort -port 8081
  if ($mobileListenerPid) {
    $resolvedServiceProcesses += [PSCustomObject]@{
      name = "mobile-web"
      pid = $mobileListenerPid
      log = $mobileLog
      healthUrl = $mobileUrl
    }
  }
}

$trackedBeforeStart = Get-TrackedProcessesFromFile
$combinedTracked = @()
$combinedTracked += $trackedBeforeStart
$combinedTracked += $startedProcesses
$combinedTracked += $resolvedServiceProcesses

$deduplicatedByName = @{}

foreach ($item in $combinedTracked) {
  if ($null -eq $item.pid) {
    continue
  }

  $currentPid = [int]$item.pid
  if (Test-ProcessAlive -processId $currentPid) {
    $serviceName = [string]$item.name
    if (-not $serviceName) {
      $serviceName = "process-$currentPid"
    }

    $deduplicatedByName[$serviceName] = [PSCustomObject]@{
      name = $serviceName
      pid = $currentPid
      log = $item.log
      healthUrl = $item.healthUrl
    }
  }
}

$deduplicated = @($deduplicatedByName.Values)

$startedProcessesJson = if ($deduplicated.Count -eq 0) {
  "[]"
} else {
  $deduplicated | ConvertTo-Json -Depth 4
}
Set-Content -Path $pidFile -Encoding utf8 -Value $startedProcessesJson

Write-Host ""
Write-Host "Done. Project is running in background mode." -ForegroundColor Green
Write-Host "API: $backendHealthUrl"
Write-Host "Control Room: $webUrl"
if ($WithMobile) {
  Write-Host "Mobile Web: $mobileUrl"
}
Write-Host "PID file: $pidFile"
Write-Host "Logs: $logDir"

if (-not $NoBrowser) {
  Start-Process $webUrl | Out-Null
  if ($WithMobile) {
    Start-Process $mobileUrl | Out-Null
  }
}
