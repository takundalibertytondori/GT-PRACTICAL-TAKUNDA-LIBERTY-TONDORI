# Wiremit Transfers Service (v1)

A small REST API that lets customers send USD to their saved recipients.
Wiremit charges **3% of the amount, minimum USD 2.00**. The customer pays the amount plus the fee.
Amounts must be between **USD 10 and USD 1,000**.

**Stack:** Node.js 22 · Express 5 · PostgreSQL 17 · `node:test` + Supertest · Docker Compose · GitHub Actions

```
db/schema.sql      Task 1: tables, keys, constraints, indexes
db/seed.sql        Task 1: sample data (4 customers, 5 recipients, 11 transfers)
db/queries.sql     Task 1: the three reporting queries
src/fee.js         Task 2: fixed fee calculation
src/money.js       exact money parsing/formatting in integer cents
src/validation.js  request validation
src/repository.js  all SQL (parameterised)
src/routes/        Task 3: endpoints
src/app.js         Express app + central error handling
test/              unit tests + API tests against a real Postgres
Dockerfile, docker-compose.yml, .env.example, .github/workflows/ci.yml   Task 4
```

### How a request flows through the code

Take `POST /transfers` as the example:

1. `src/server.js` starts Express and creates the database connection pool (`src/db.js`).
2. `src/app.js` parses the JSON body and sends `/transfers` requests to `src/routes/transfers.js`.
3. The route calls `validateCreateTransfer()` (`src/validation.js`). It checks the body and turns the amount into integer cents using `toCents()` (`src/money.js`).
4. The route asks `src/repository.js` whether the customer exists and whether the recipient is theirs. All SQL lives in that one file.
5. `calculateFeeCents()` (`src/fee.js`) works out the fee, and the repository INSERTs the transfer as PENDING.
6. Any error that is thrown, at any step, reaches the single error handler at the bottom of `src/app.js`. It turns the error into the standard JSON error response.

## Where I chose to focus, and why

**Backend: a clean, well-validated API with thorough tests.** I also put care into the **data** layer,
because a payments service should be correct before it is anything else:

- Money is never a float. It's `NUMERIC(12,2)` in the database and integer cents in the code.
- Every business rule is enforced **twice**: in the API (for clear error messages) and in the
  database (as `CHECK` and foreign-key constraints, so bad data can't get in even if someone bypasses the API).
- The tests hit a **real PostgreSQL database**, not mocks. 52 tests cover the fee rules, validation,
  every endpoint, error cases and a concurrent-cancel race.

I kept the DevOps part solid but simple. I did not build a web UI.

## Quick start (Docker)

Requirements: Docker with Docker Compose v2.

```bash
cp .env.example .env          # then change POSTGRES_PASSWORD
docker compose up --build     # starts Postgres + API, loads schema and sample data
```

The API runs on **http://localhost:3000**, and Postgres on host port **5433**.

```bash
curl http://localhost:3000/health          # {"status":"ok"}
```

The schema and sample data load only when the database volume is empty.
To start again from a clean database: `docker compose down -v && docker compose up --build`.

### Run the reporting queries

```bash
docker compose exec db psql -U wiremit -d wiremit -f /queries/queries.sql
```

## Run without Docker

You need Node.js 20+ and a PostgreSQL server.

```bash
npm ci
createdb wiremit
psql -d wiremit -f db/schema.sql -f db/seed.sql
PGHOST=localhost PGUSER=postgres PGPASSWORD=... PGDATABASE=wiremit npm start
```

Database settings come only from environment variables: the standard `PGHOST`, `PGPORT`, `PGUSER`,
`PGPASSWORD`, `PGDATABASE` (or `DATABASE_URL`), plus `PORT` for the API.

## Running the tests

```bash
npm run test:unit     # fee + validation unit tests, no database needed

# Everything (unit + API). Needs a reachable Postgres; the test database is
# created automatically and RESET before every test.
PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres PGDATABASE=wiremit_test npm test

# Or use the Docker Compose database (after `docker compose up -d`). The tests create and
# use a separate wiremit_test database, so the demo data in `wiremit` is not touched.
set -a; . ./.env; set +a
PGHOST=localhost PGPORT=5433 PGUSER=$POSTGRES_USER PGPASSWORD=$POSTGRES_PASSWORD PGDATABASE=wiremit_test npm test
```

As a safety guard, the tests refuse to run unless the database name contains `test`.
CI (`.github/workflows/ci.yml`) runs on every push. It runs all tests against a Postgres service,
then builds the Docker stack, smoke-tests the live API and runs `queries.sql`.

## API

All amounts are **strings with 2 decimals** (`"103.00"`), so no client turns them into floats.
Every error has the same shape:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "amount must be between 10.00 and 1000.00 USD",
             "details": [ { "field": "amount", "message": "amount must be between 10.00 and 1000.00 USD" } ] } }
```

| Method & path | Success | Errors |
|---|---|---|
| `GET /health` | `200 {"status":"ok"}` | `503` database unreachable |
| `POST /transfers` | `201` + transfer, `Location` header | `400` `VALIDATION_ERROR`, `INVALID_JSON`, `CUSTOMER_NOT_FOUND`, `RECIPIENT_NOT_FOUND` |
| `GET /transfers/{id}` | `200` transfer | `400` `INVALID_ID`, `404` |
| `PATCH /transfers/{id}/cancel` | `200` cancelled transfer | `404`, `409` `TRANSFER_NOT_PENDING` |
| `GET /customers/{id}/transfers[?status=PAID]` | `200 {customerId, status, count, transfers}`, newest first | `400` `INVALID_STATUS`, `404` |

```bash
# Create a transfer
curl -X POST localhost:3000/transfers -H 'Content-Type: application/json' \
     -d '{"customerId": 1, "recipientId": 1, "amount": 100}'
# -> 201 {"id":12,"customerId":1,"recipientId":1,"currency":"USD","amount":"100.00",
#         "fee":"3.00","total":"103.00","status":"PENDING","createdAt":"...","updatedAt":"..."}

# Invalid: amount too small, and recipient 3 belongs to another customer
curl -X POST localhost:3000/transfers -H 'Content-Type: application/json' \
     -d '{"customerId": 1, "recipientId": 1, "amount": 5}'      # -> 400 VALIDATION_ERROR
curl -X POST localhost:3000/transfers -H 'Content-Type: application/json' \
     -d '{"customerId": 1, "recipientId": 3, "amount": 50}'     # -> 400 RECIPIENT_NOT_FOUND

curl localhost:3000/transfers/12
curl -X PATCH localhost:3000/transfers/12/cancel                 # -> 200 CANCELLED
curl -X PATCH localhost:3000/transfers/12/cancel                 # -> 409 TRANSFER_NOT_PENDING
curl 'localhost:3000/customers/1/transfers?status=pending'
```

## Task 2: what was wrong with `calculate_fee`

| # | Bug | Effect | Fix |
|---|---|---|---|
| 1 | `amount * 0.3` | charges 30%, not 3% | rate is 3% (300 basis points) |
| 2 | `fee == 2` | compares instead of assigning, so the minimum is never applied | `Math.max(fee, 2.00)` |
| 3 | `round(fee)` | rounds to whole dollars (66.67 → 20, not 2.00) | round to cents |
| 4 | float arithmetic | `0.1 + 0.2 != 0.3`, so money drifts | integer cents |
| 5 | Python `round()` | banker's rounding (`round(2.5) == 2`) | explicit round-half-up |
| 6 | no input checks | garbage in, garbage out | rejects invalid amounts |

The fixed version is in `src/fee.js`, and the tests (including the five cases from the brief) are in `test/fee.test.js`.

## Design decisions

- **The database guarantees the recipient belongs to the customer.** `transfers` has a composite
  foreign key `(recipient_id, customer_id) → recipients(id, customer_id)`. Sending to another
  customer's recipient is impossible even with a raw `INSERT`.
- **Cancel is one atomic SQL statement:** `UPDATE … SET status='CANCELLED' WHERE id=$1 AND status='PENDING'`.
  Two simultaneous cancels, or a cancel racing a payment, can never both win. A test proves it.
- **Other customers' recipients stay hidden.** "Recipient doesn't exist" and "recipient belongs to
  someone else" return the same message, so the API never leaks another customer's data.
- **All validation errors come back at once** (a `details` array), not one per request.
- **The app gets its database passed in** (`createApp({ db })`). Tests use a test database, or a fake
  "down" database to test the `503` health check.
- **Internal errors are never leaked.** Unknown errors return a generic `500`, and the details go only to the server log.

## Assumptions

- **Amount input:** a JSON number or numeric string with **at most 2 decimals** (`10.005` is rejected
  rather than silently rounded). 10.00 and 1000.00 are both allowed.
- **IDs** are positive integers. `customerId: "1"` (a string) is rejected, so the API contract stays strict.
- **Unknown customer or recipient in `POST /transfers` returns 400**, as the brief says ("400 … for invalid input").
  For path resources (`/transfers/{id}`, `/customers/{id}`) a missing one returns **404**.
- **`?status=` is case-insensitive** (`pending` = `PENDING`). An unknown status returns 400.
- **Query (b), "this month":** the current calendar month in **Harare time (Africa/Harare)**.
  FAILED and CANCELLED transfers are **excluded** (no money moved, no fee earned); PENDING and PAID are counted.
- **Query (c):** a customer who has *any* transfer, in any status, has "sent a transfer".
- **Sample data** uses dates relative to `now()`, so the queries show results whenever you run them.
  (If you load it in the first few hours of a month, some "this month" rows fall into the previous month.)
- Only `PENDING → CANCELLED` is implemented. Moving to PAID or FAILED would come from a payment provider later.

## Not done / what I would do next

- **Idempotency keys** on `POST /transfers` (`Idempotency-Key` header). Today a retried request on a
  flaky network creates a duplicate transfer. This is the first thing I'd add for a payments API.
- **Authentication and authorisation.** Right now any caller can act as any customer. The customer
  should come from a token, not the request body.
- **Pagination** for `GET /customers/{id}/transfers` (cursor on `created_at, id`).
- **Migrations tool** (e.g. node-pg-migrate) instead of `schema.sql` with `DROP TABLE`.
- **Status history / audit table**, structured logging with request IDs, and metrics.
- Endpoints to manage customers and recipients, and to mark transfers PAID or FAILED.
- A small web page for creating and viewing transfers.

## Demo script (Task 5)

1. `cp .env.example .env && docker compose up --build`, then `curl localhost:3000/health`
2. Create a transfer: the `POST` above. Note the fee of 3.00 and the total of 103.00.
3. Try invalid ones: an amount of 5, and recipient 3 for customer 1.
4. Cancel it, then cancel again to show the `409`.
5. `docker compose exec db psql -U wiremit -d wiremit -f /queries/queries.sql`
6. `npm test` to show the test suite.
