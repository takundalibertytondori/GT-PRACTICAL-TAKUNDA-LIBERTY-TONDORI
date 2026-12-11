-- Wiremit transfers - reporting queries
-- Run with:  docker compose exec db psql -U wiremit -d wiremit -f /queries/queries.sql
--      or:   psql "$DATABASE_URL" -f db/queries.sql


-- (a) PENDING transfers older than 1 hour, with customer and recipient names.
--     Oldest THE first, because those are the most urgent to look at.
--     Uses the partial index idx_transfers_pending_created.
SELECT
    t.id                         AS transfer_id,
    c.full_name                  AS customer_name,
    r.full_name                  AS recipient_name,
    t.amount,
    t.fee,
    t.total,
    t.created_at,
    date_trunc('minute', now() - t.created_at) AS pending_for
FROM transfers  t
JOIN customers  c ON c.id = t.customer_id
JOIN recipients r ON r.id = t.recipient_id
WHERE t.status = 'PENDING'
  AND t.created_at < now() - interval '1 hour'
ORDER BY t.created_at ASC;


-- (b) Total amount and total fees per customer for this month, highest first.
--     Assumptions (see README):
--       * "This month" is the current calendar month in Harare time
--         (Africa/Harare, UTC+2), not UTC.
--       * FAILED and CANCELLED transfers are excluded: no money moved
--         and no fee was earned. PENDING and PAID are counted.
--       * "Highest first" = highest total amount; ties broken by fees.
SELECT
    c.id                AS customer_id,
    c.full_name         AS customer_name,
    COUNT(*)            AS transfer_count,
    SUM(t.amount)       AS total_amount,
    SUM(t.fee)          AS total_fees
FROM transfers t
JOIN customers c ON c.id = t.customer_id
WHERE t.status IN ('PENDING', 'PAID')
  AND t.created_at >= date_trunc('month', now() AT TIME ZONE 'Africa/Harare') AT TIME ZONE 'Africa/Harare'
  AND t.created_at <  (date_trunc('month', now() AT TIME ZONE 'Africa/Harare') + interval '1 month') AT TIME ZONE 'Africa/Harare'
GROUP BY c.id, c.full_name
ORDER BY total_amount DESC, total_fees DESC;


-- (c) Customers who have never sent a transfer (of any status).
--     NOT EXISTS is safe with NULLs and stops at the first match per customer.
SELECT
    c.id,
    c.full_name,
    c.email,
    c.created_at
FROM customers c
WHERE NOT EXISTS (
    SELECT 1 FROM transfers t WHERE t.customer_id = c.id
)
ORDER BY c.id;
