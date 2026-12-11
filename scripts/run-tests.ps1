# Runs all automated tests (unit + API) inside a Node.js 22 container,
# so Node.js does not need to be installed on this laptop.
. (Join-Path $PSScriptRoot 'common.ps1')
Title 'Running the automated tests'

if (-not (Test-DockerRunning)) { exit 1 }
$db = (& docker compose ps -q db | Out-String).Trim()
if (-not $db) { Bad 'The database is not running. Double-click "1 - Start Wiremit" first.'; exit 1 }

$vars = Read-EnvFile
Say 'The tests use their own separate database (wiremit_test),' Gray
Say 'so your demo data is not touched. This takes about 1 minute.' Gray
Say ''

# The project is mounted read-only and copied inside the container, so nothing
# is written to this folder. The container shares the database's network.
$inner = 'cp -r /src /app && cd /app && npm ci --no-audit --no-fund --loglevel=error ' +
         '&& npm test > /tmp/out.txt 2>&1; s=$?; grep -E ''^# (tests|pass|fail)'' /tmp/out.txt; ' +
         'grep -B2 -A12 ''^not ok'' /tmp/out.txt; exit $s'
# (No double quotes inside $inner: Windows PowerShell 5.1 would mangle them.)
$output = & docker run --rm --network "container:$db" -v "${Project}:/src:ro" `
  -e PGHOST=localhost -e PGPORT=5432 `
  -e "PGUSER=$($vars['POSTGRES_USER'])" -e "PGPASSWORD=$($vars['POSTGRES_PASSWORD'])" `
  -e PGDATABASE=wiremit_test -e npm_config_update_notifier=false `
  node:22-alpine sh -c $inner
$code = $LASTEXITCODE
$output | ForEach-Object { Say "  $_" }

$total  = ($output | Select-String '^# tests (\d+)' | ForEach-Object { $_.Matches[0].Groups[1].Value }) -join ''
$passed = ($output | Select-String '^# pass (\d+)'  | ForEach-Object { $_.Matches[0].Groups[1].Value }) -join ''
if ($code -eq 0 -and $total -and $total -eq $passed) {
  Title "SUCCESS: all $total tests passed"
} else {
  Title 'SOME TESTS FAILED (or could not run)'
  Bad 'Read the messages above. If it says it could not download, check the internet.'
  exit 1
}
