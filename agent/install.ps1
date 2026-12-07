# pq installer for Windows (PowerShell 5.1+).
#   irm https://<your-site>/install.ps1 | iex
# Downloads pq-windows-<arch>.exe from your release host, checks its SHA-256,
# installs it to %LOCALAPPDATA%\pq\bin and adds that folder to your user PATH.
#
# Environment:
#   PQ_REPO          GitHub "owner/repo" that publishes the release assets
#   PQ_RELEASE_BASE  full base URL of the assets instead (overrides PQ_REPO)
#   PQ_VERSION       release tag, e.g. v0.1.0 (default: latest)
#   PQ_BINARY        install this local file instead of downloading (e.g. dist\pq-windows-x64.exe)
#   PQ_INSTALL_DIR   where to install (default: %LOCALAPPDATA%\pq\bin)
$ErrorActionPreference = 'Stop'

function Get-EnvOr([string]$Name, [string]$Default) {
  $v = [Environment]::GetEnvironmentVariable($Name)
  if ([string]::IsNullOrEmpty($v)) { return $Default } else { return $v }
}

$Repo = Get-EnvOr 'PQ_REPO' 'quorlock/quorlock'
$Version = Get-EnvOr 'PQ_VERSION' 'latest'
$InstallDir = Get-EnvOr 'PQ_INSTALL_DIR' (Join-Path $env:LOCALAPPDATA 'pq\bin')

$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
$asset = "pq-windows-$arch.exe"
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("pq-install-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$tmpExe = Join-Path $tmp 'pq.exe'

try {
  if ($env:PQ_BINARY) {
    if (-not (Test-Path $env:PQ_BINARY)) { throw "PQ_BINARY not found: $env:PQ_BINARY" }
    Copy-Item $env:PQ_BINARY $tmpExe
    Write-Host "pq-install: installing local file $env:PQ_BINARY (no checksum to compare against)"
  } else {
    if ($env:PQ_RELEASE_BASE) {
      $base = $env:PQ_RELEASE_BASE.TrimEnd('/')
    } else {
      if ($Repo.StartsWith('OWNER/')) { throw 'no release host configured: set $env:PQ_REPO = "owner/repo" or $env:PQ_RELEASE_BASE, or build from source (see agent/README.md)' }
      if ($Version -eq 'latest') { $base = "https://github.com/$Repo/releases/latest/download" }
      else { $base = "https://github.com/$Repo/releases/download/$Version" }
    }
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    Write-Host "pq-install: downloading $asset from $base"
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest -UseBasicParsing -Uri "$base/$asset" -OutFile $tmpExe
    $sumFile = Join-Path $tmp 'pq.sha256'
    Invoke-WebRequest -UseBasicParsing -Uri "$base/$asset.sha256" -OutFile $sumFile
    $expected = ((Get-Content $sumFile -Raw).Trim() -split '\s+')[0].ToLower()
    $actual = (Get-FileHash -Algorithm SHA256 $tmpExe).Hash.ToLower()
    if ($expected -ne $actual) { throw "checksum mismatch (expected $expected, got $actual); not installing" }
    Write-Host "pq-install: checksum ok ($actual)"
  }

  New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
  $dest = Join-Path $InstallDir 'pq.exe'
  Move-Item -Force $tmpExe $dest
  Write-Host "pq-install: installed $dest"

  $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  $parts = @()
  if ($userPath) { $parts = $userPath.Split(';') | Where-Object { $_ -ne '' } }
  if ($env:PQ_NO_MODIFY_PATH) {
    Write-Host "pq-install: PATH left unchanged (PQ_NO_MODIFY_PATH)"
  } elseif ($parts -notcontains $InstallDir) {
    [Environment]::SetEnvironmentVariable('Path', (($parts + $InstallDir) -join ';'), 'User')
    $env:Path = "$env:Path;$InstallDir"
    Write-Host "pq-install: added $InstallDir to your user PATH (open a new terminal to pick it up)"
  }
  & $dest --version
  Write-Host 'pq-install: set an API key (e.g. $env:ANTHROPIC_API_KEY = "...") or run Ollama locally, then run: pq'
} finally {
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
