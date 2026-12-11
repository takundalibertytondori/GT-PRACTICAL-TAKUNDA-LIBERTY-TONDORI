# Starts the Wiremit service (database + API) with Docker.
#   start.ps1          start (first time: builds everything and loads the sample data)
#   start.ps1 -Reset   delete the database and start again with fresh sample data
param([switch]$Reset)
. (Join-Path $PSScriptRoot 'common.ps1')

if ($Reset) { Title 'Resetting Wiremit to a fresh database' } else { Title 'Starting Wiremit' }

if (-not (Test-DockerRunning)) { exit 1 }
Ok 'Docker Desktop is running'

# Create the settings file (.env) the first time, with a random local password.
if (-not (Test-Path '.env')) {
  $chars = [char[]]'abcdefghijkmnpqrstuvwxyz23456789'
  $password = -join (1..20 | ForEach-Object { $chars[(Get-Random -Maximum $chars.Length)] })
  $lines = Get-Content '.env.example' | ForEach-Object {
    if ($_ -match '^POSTGRES_PASSWORD=') { "POSTGRES_PASSWORD=$password" } else { $_ }
  }
  # Unix line endings, no byte-order mark: the format Docker Compose expects.
  [IO.File]::WriteAllText((Join-Path $Project '.env'), (($lines -join "`n") + "`n"))
  Ok 'Created the settings file (.env) with a random local database password'
} else {
  Ok 'Settings file (.env) already exists'
}

if ($Reset) {
  Say 'Removing the old containers and database...' Gray
  & docker compose down -v
  if ($LASTEXITCODE -ne 0) { Bad 'Could not stop the old containers.'; exit 1 }
  Ok 'Old database deleted'
}

Say ''
Say 'Building and starting the database and the API.' Gray
Say 'The FIRST time this downloads about 700 MB and can take 5-10 minutes.' Yellow
Say ''
& docker compose up -d --build
if ($LASTEXITCODE -ne 0) {
  Bad 'Docker could not start the service. Read the red messages above.'
  Bad 'Common causes: no internet on first run, or port 3000/5433 already in use.'
  exit 1
}

if (Wait-ForApi 120) {
  $base = Get-ApiBase
  Title 'SUCCESS: Wiremit is running'
  Ok "API address:   $base"
  Ok "Health check:  $base/health  answers {""status"":""ok""}"
  Say ''
  Say 'Next: double-click "2 - Run Tests" or "3 - Live Demo".' Cyan
} else {
  Bad 'The service started but is not answering. Run "5 - Stop Wiremit", then try again.'
  & docker compose ps
  exit 1
}
