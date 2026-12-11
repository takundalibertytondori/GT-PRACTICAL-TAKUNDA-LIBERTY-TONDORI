# Step-by-step live demo for Task 5. Press Enter to move to each next step.
#   demo.ps1            interactive (for the call and for practice)
#   demo.ps1 -NoPause   runs all steps without stopping (quick check)
param([switch]$NoPause)
. (Join-Path $PSScriptRoot 'common.ps1')

$script:Passed = 0
$script:Failed = 0

function Next-Step($text) {
  if (-not $NoPause) { Write-Host ''; Read-Host "Press Enter to $text" | Out-Null }
}

function Show-Json($body) {
  try { $pretty = ($body | ConvertFrom-Json | ConvertTo-Json -Depth 6) } catch { $pretty = $body }
  $pretty -split "`r?`n" | ForEach-Object { Write-Host "      $_" -ForegroundColor Gray }
}

# Sends one request, prints it, and checks the HTTP status code.
function Step($number, $title, $method, $path, $json, $expectedCode, $meaning) {
  Title "Step $number. $title"
  Say "  Request:  $method $path" Cyan
  if ($json) { Say "  Body:     $json" Cyan }
  $r = Invoke-Api $method $path $json
  Say "  Answer:   HTTP $($r.Code)" Cyan
  Show-Json $r.Body
  if ($r.Code -eq $expectedCode) {
    $script:Passed++
    Ok "Got $expectedCode as expected. $meaning"
  } else {
    $script:Failed++
    Bad "Expected $expectedCode but got $($r.Code)."
  }
  return $r
}

Title 'Wiremit transfers service: live demo'
Say '  This creates a transfer, tries two invalid ones, cancels a transfer,'
Say '  and shows the results of the three reporting queries.'
$health = Invoke-Api 'GET' '/health' $null
if ($health.Code -ne 200) { Bad 'The service is not running. Double-click "1 - Start Wiremit" first.'; exit 1 }

Next-Step 'check the health of the service'
$null = Step 1 'Is the service healthy?' 'GET' '/health' $null 200 'The API is up and can reach the database.'

Next-Step 'create a transfer of USD 100'
$created = Step 2 'Create a transfer: customer 1 sends USD 100 to recipient 1' 'POST' '/transfers' `
  '{"customerId": 1, "recipientId": 1, "amount": 100}' 201 'Transfer saved as PENDING.'
$id = $null
try {
  $t = $created.Body | ConvertFrom-Json
  $id = $t.id
  Say "  In plain words: transfer number $($t.id), amount $($t.amount) + fee $($t.fee) (3%, minimum 2.00) = total $($t.total). Status: $($t.status)." Yellow
} catch { }
if (-not $id) { Bad 'No transfer was created, so the cancel steps cannot run.'; $id = 999999 }

Next-Step 'try an INVALID transfer (amount too small)'
$null = Step 3 'Invalid: amount of USD 5 (the minimum is 10)' 'POST' '/transfers' `
  '{"customerId": 1, "recipientId": 1, "amount": 5}' 400 'Rejected with a clear message.'

Next-Step "try an INVALID transfer (someone else's recipient)"
$null = Step 4 "Invalid: customer 1 sends to recipient 3, who belongs to another customer" 'POST' '/transfers' `
  '{"customerId": 1, "recipientId": 3, "amount": 50}' 400 'Rejected: you can only send to your own saved recipients.'

Next-Step "look up transfer $id"
$null = Step 5 "Look up transfer $id" 'GET' "/transfers/$id" $null 200 'Found it. Status is still PENDING.'

Next-Step "cancel transfer $id"
$null = Step 6 "Cancel transfer $id" 'PATCH' "/transfers/$id/cancel" $null 200 'Status is now CANCELLED.'

Next-Step "try to cancel transfer $id AGAIN"
$null = Step 7 "Cancel transfer $id again" 'PATCH' "/transfers/$id/cancel" $null 409 'Refused: only PENDING transfers can be cancelled.'

Next-Step 'ask for a transfer that does not exist'
$null = Step 8 'Look up transfer 999999 (does not exist)' 'GET' '/transfers/999999' $null 404 'Not found, as it should be.'

Next-Step "list customer 1's transfers (newest first)"
$null = Step 9 "List customer 1's transfers, newest first" 'GET' '/customers/1/transfers' $null 200 'Newest first.'

Next-Step 'run the three reporting queries'
Title 'Step 10. The three reporting queries (db/queries.sql)'
Say '  You will see three tables, in this order:' Yellow
Say '    (a) PENDING transfers older than 1 hour, with customer and recipient names' Yellow
Say '    (b) Total amount and total fees per customer this month, highest first' Yellow
Say '    (c) Customers who have never sent a transfer' Yellow
Say ''
$vars = Read-EnvFile
$user = 'wiremit'; if ($vars['POSTGRES_USER']) { $user = $vars['POSTGRES_USER'] }
$dbname = 'wiremit'; if ($vars['POSTGRES_DB']) { $dbname = $vars['POSTGRES_DB'] }
& docker compose exec -T db psql -U $user -d $dbname -f /queries/queries.sql
if ($LASTEXITCODE -eq 0) { $script:Passed++; Ok 'All three queries ran.' } else { $script:Failed++; Bad 'The queries did not run.' }

if ($script:Failed -eq 0) {
  Title "DEMO COMPLETE: all $($script:Passed) checks OK"
} else {
  Title "DEMO FINISHED WITH PROBLEMS: $($script:Passed) OK, $($script:Failed) not OK"
  exit 1
}
if (-not $NoPause) {
  Say ''
  Say '  Tip: before the real call, double-click "4 - Reset Database" so the demo' Cyan
  Say '  starts clean (the new transfer will then be number 12 again).' Cyan
}
