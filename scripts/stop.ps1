# Stops the Wiremit service. The data is kept (use "4 - Reset Database" to wipe it).
. (Join-Path $PSScriptRoot 'common.ps1')
Title 'Stopping Wiremit'
if (-not (Test-DockerRunning)) { exit 1 }
& docker compose down
if ($LASTEXITCODE -eq 0) { Ok 'Wiremit is stopped. Your data is kept for next time.' } else { Bad 'Could not stop it. Read the messages above.'; exit 1 }
