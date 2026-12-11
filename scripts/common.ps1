# Shared helpers for the Wiremit Windows scripts.
# Works in Windows PowerShell 5.1 (built into Windows) and PowerShell 7.

$Project = (Resolve-Path (Join-Path $PSScriptRoot '..\wiremit-transfers')).Path
Set-Location $Project

function Say($text, $color = 'White') { Write-Host $text -ForegroundColor $color }
function Ok($text)   { Write-Host "  [OK]      $text" -ForegroundColor Green }
function Bad($text)  { Write-Host "  [PROBLEM] $text" -ForegroundColor Red }
function Title($text) {
  Write-Host ''
  Write-Host ('=' * 70) -ForegroundColor DarkGreen
  Write-Host "  $text" -ForegroundColor Green
  Write-Host ('=' * 70) -ForegroundColor DarkGreen
}

function Read-EnvFile {
  $vars = @{}
  if (Test-Path '.env') {
    foreach ($line in Get-Content '.env') {
      if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') { $vars[$Matches[1]] = $Matches[2].Trim() }
    }
  }
  return $vars
}

function Get-ApiBase {
  $vars = Read-EnvFile
  $port = '3000'
  if ($vars.ContainsKey('API_PORT') -and $vars['API_PORT']) { $port = $vars['API_PORT'] }
  return "http://localhost:$port"
}

function Test-DockerRunning {
  if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Bad 'Docker is not installed. Install Docker Desktop first (see the guide, Part 1).'
    return $false
  }
  & docker info *> $null
  if ($LASTEXITCODE -ne 0) {
    Bad 'Docker Desktop is not running. Open Docker Desktop, wait until it says'
    Bad '"Engine running" (bottom-left corner), then try again.'
    return $false
  }
  return $true
}

# Sends an HTTP request and returns the status code and body, even for 4xx/5xx.
Add-Type -AssemblyName System.Net.Http
$script:Http = New-Object System.Net.Http.HttpClient
$script:Http.Timeout = [TimeSpan]::FromSeconds(10)
function Invoke-Api($method, $path, $json) {
  $req = New-Object System.Net.Http.HttpRequestMessage((New-Object System.Net.Http.HttpMethod $method), ((Get-ApiBase) + $path))
  if ($json) { $req.Content = New-Object System.Net.Http.StringContent($json, [Text.Encoding]::UTF8, 'application/json') }
  try {
    $res = $script:Http.SendAsync($req).GetAwaiter().GetResult()
    return [pscustomobject]@{ Code = [int]$res.StatusCode; Body = $res.Content.ReadAsStringAsync().GetAwaiter().GetResult() }
  } catch {
    return [pscustomobject]@{ Code = 0; Body = 'No answer from the API (is it started?)' }
  }
}

function Wait-ForApi($seconds = 120) {
  Say "Waiting for the service to answer (up to $seconds seconds)..." Gray
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    $r = Invoke-Api 'GET' '/health' $null
    if ($r.Code -eq 200) { return $true }
    Start-Sleep -Seconds 2
  }
  return $false
}
