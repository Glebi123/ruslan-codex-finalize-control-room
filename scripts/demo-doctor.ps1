param(
  [switch]$WithMobile
)

$ErrorActionPreference = "Continue"

$repoRoot = Split-Path -Parent $PSScriptRoot
$requiredNodeVersion = [Version]"20.19.4"
$requiredDbTables = @(
  "orders",
  "audit_logs",
  "auth_otp_codes",
  "device_tokens",
  "document_templates",
  "specialist_phone_whitelist"
)

$apiHealthUrl = "http://localhost:3020/api/v1/health"
$webUrl = "http://localhost:3000"
$mobileUrl = "http://localhost:8081"

$issues = New-Object System.Collections.Generic.List[string]
$script:warningsCount = 0

function Add-Issue([string]$message) {
  $issues.Add($message) | Out-Null
  Write-Host "[FAIL] $message" -ForegroundColor Red
}

function Add-Ok([string]$message) {
  Write-Host "[OK]   $message" -ForegroundColor Green
}

function Add-Warn([string]$message) {
  $script:warningsCount++
  Write-Host "[WARN] $message" -ForegroundColor Yellow
}

function Test-HttpReady([string]$url) {
  try {
    $null = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 4
    return $true
  } catch {
    return $false
  }
}

function Command-Exists([string]$name) {
  return [bool](Get-Command $name -ErrorAction SilentlyContinue)
}

function Check-NodeVersion {
  if (-not (Command-Exists "node")) {
    Add-Issue "Node.js не найден в PATH."
    return
  }

  $nodeRaw = (& node -v).Trim()
  try {
    $actual = [Version]($nodeRaw.TrimStart("v"))
    if ($actual -lt $requiredNodeVersion) {
      Add-Warn "Node.js $nodeRaw. Рекомендуется >= v$requiredNodeVersion."
    } else {
      Add-Ok "Node.js $nodeRaw"
    }
  } catch {
    Add-Warn "Не удалось распознать версию Node.js: $nodeRaw"
  }
}

function Check-Npm {
  if (-not (Command-Exists "npm")) {
    Add-Issue "npm не найден в PATH."
    return
  }

  $npmVersion = (& npm -v).Trim()
  Add-Ok "npm $npmVersion"
}

function Check-Dependencies {
  $rootModules = Join-Path $repoRoot "node_modules"
  $apiModules = Join-Path $repoRoot "apps\api\node_modules"
  $mobileModules = Join-Path $repoRoot "apps\mobile\node_modules"

  if (Test-Path $rootModules) {
    Add-Ok "root dependencies установлены"
  } else {
    Add-Issue "Не найден root node_modules (выполните npm ci)."
  }

  if (Test-Path $apiModules) {
    Add-Ok "apps/api dependencies установлены"
  } else {
    Add-Issue "Не найден apps/api/node_modules (выполните npm --prefix apps/api ci)."
  }

  if ($WithMobile) {
    if (Test-Path $mobileModules) {
      Add-Ok "apps/mobile dependencies установлены"
    } else {
      Add-Issue "Не найден apps/mobile/node_modules (выполните npm --prefix apps/mobile ci)."
    }
  }
}

function Check-Docker {
  if (-not (Command-Exists "docker")) {
    Add-Issue "Docker CLI не найден."
    return $false
  }

  try {
    docker version | Out-Null
    Add-Ok "Docker daemon доступен"
    return $true
  } catch {
    Add-Issue "Docker daemon недоступен. Запустите Docker Desktop."
    return $false
  }
}

function Check-Containers {
  $expected = @("eco-postgres", "eco-redis", "eco-minio")
  $lines = docker ps -a --format "{{.Names}}|{{.Status}}"
  $map = @{}
  $runningMap = @{}

  foreach ($line in $lines) {
    $parts = $line -split "\|", 2
    if ($parts.Count -eq 2) {
      $map[$parts[0]] = $parts[1]
    }
  }

  foreach ($name in $expected) {
    if (-not $map.ContainsKey($name)) {
      Add-Issue "Контейнер '$name' не создан."
      $runningMap[$name] = $false
      continue
    }

    $status = [string]$map[$name]
    if ($status -match "^Up") {
      Add-Ok "Контейнер '$name' запущен ($status)"
      $runningMap[$name] = $true
    } else {
      Add-Warn "Контейнер '$name' не запущен ($status)."
      $runningMap[$name] = $false
    }
  }

  return $runningMap
}

function Check-Endpoints {
  if (Test-HttpReady $apiHealthUrl) {
    Add-Ok "API доступен: $apiHealthUrl"
  } else {
    Add-Warn "API недоступен: $apiHealthUrl"
  }

  if (Test-HttpReady $webUrl) {
    Add-Ok "WEB доступен: $webUrl"
  } else {
    Add-Warn "WEB недоступен: $webUrl"
  }

  if ($WithMobile) {
    if (Test-HttpReady $mobileUrl) {
      Add-Ok "Mobile web доступен: $mobileUrl"
    } else {
      Add-Warn "Mobile web недоступен: $mobileUrl"
    }
  }
}

function Test-DbTableExists([string]$tableName) {
  $query = "select to_regclass('public.$tableName') is not null;"
  $raw = docker exec eco-postgres psql -U postgres -d eco_service -tAc $query 2>$null
  if ($LASTEXITCODE -ne 0) {
    return $false
  }

  return ($raw.Trim() -eq "t")
}

function Check-DbSchema {
  $allGood = $true

  foreach ($tableName in $requiredDbTables) {
    if (-not (Test-DbTableExists -tableName $tableName)) {
      Add-Warn "В БД отсутствует таблица '$tableName'."
      $allGood = $false
    }
  }

  if ($allGood) {
    Add-Ok "Базовая схема БД готова"
  }
}

Write-Host ""
Write-Host "=== ECO-SERVICE Demo Doctor ===" -ForegroundColor Cyan
Write-Host "Repo: $repoRoot"
Write-Host ""

Check-NodeVersion
Check-Npm
Check-Dependencies

$dockerOk = Check-Docker
if ($dockerOk) {
  $containers = Check-Containers
  if ($containers["eco-postgres"]) {
    Check-DbSchema
  } else {
    Add-Warn "Проверка схемы БД пропущена: eco-postgres не запущен."
  }
}

Check-Endpoints

Write-Host ""
if ($issues.Count -eq 0) {
  if ($warningsCount -gt 0) {
    Write-Host "Result: критичных проблем нет, но есть предупреждения ($warningsCount)." -ForegroundColor Yellow
  } else {
    Write-Host "Result: окружение полностью готово." -ForegroundColor Green
  }
  exit 0
}

Write-Host "Result: обнаружены проблемы, требующие исправления." -ForegroundColor Red
Write-Host ("Всего критичных проблем: " + $issues.Count) -ForegroundColor Red
exit 1
