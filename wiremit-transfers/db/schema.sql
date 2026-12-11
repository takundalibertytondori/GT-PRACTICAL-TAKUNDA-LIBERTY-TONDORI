-- Wiremit transfers service - database schema (PostgreSQL 14+)
--
-- Design notes
--   * Money is stored as NUMERIC(12,2), never FLOAT, so 0.1 + 0.2 really is 0.30.
--   * All timestamps are TIMESTAMPTZ (stored in UTC, shown in any zone).
--   * Business rules are enforced in the database as well as in the API,
--     so bad data cannot get in even if someone bypasses the API.

DROP TABLE IF EXISTS transfers;
DROP TABLE IF EXISTS recipients;
DROP TABLE IF EXISTS customers;

CREATE TABLE customers (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name   VARCHAR(120) NOT NULL CHECK (length(trim(full_name)) > 0),
    email       VARCHAR(254) NOT NULL UNIQUE CHECK (email LIKE '%_@_%'),
    phone       VARCHAR(20),
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE recipients (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id  BIGINT       NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
    full_name    VARCHAR(120) NOT NULL CHECK (length(trim(full_name)) > 0),
    phone        VARCHAR(20),
    country      CHAR(2)      NOT NULL DEFAULT 'ZW' CHECK (country ~ '^[A-Z]{2}$'), -- ISO 3166-1 alpha-2
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    -- Lets transfers reference (recipient, customer) as a pair - see below.
    UNIQUE (id, customer_id)
);

CREATE INDEX idx_recipients_customer ON recipients (customer_id);

CREATE TABLE transfers (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id   BIGINT        NOT NULL REFERENCES customers (id) ON DELETE RESTRICT,
    recipient_id  BIGINT        NOT NULL,
    amount        NUMERIC(12,2) NOT NULL CHECK (amount BETWEEN 10.00 AND 1000.00),
    fee           NUMERIC(12,2) NOT NULL CHECK (fee >= 2.00),
    total         NUMERIC(12,2) NOT NULL,
    status        VARCHAR(10)   NOT NULL DEFAULT 'PENDING'
                  CHECK (status IN ('PENDING', 'PAID', 'FAILED', 'CANCELLED')),
    created_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),

    -- The customer pays the amount plus the fee.
    CONSTRAINT transfers_total_is_amount_plus_fee CHECK (total = amount + fee),

    -- Composite foreign key: the recipient must belong to THIS customer.
    -- A transfer from customer 1 to customer 2's recipient is impossible,
    -- even with a direct INSERT.
    CONSTRAINT transfers_recipient_belongs_to_customer
        FOREIGN KEY (recipient_id, customer_id)
        REFERENCES recipients (id, customer_id) ON DELETE RESTRICT
);

-- "A customer's transfers, newest first" (GET /customers/{id}/transfers, query b).
CREATE INDEX idx_transfers_customer_created ON transfers (customer_id, created_at DESC);

-- "PENDING transfers older than 1 hour" (query a). Partial index: small,
-- because only PENDING rows are in it.
CREATE INDEX idx_transfers_pending_created ON transfers (created_at) WHERE status = 'PENDING';

-- FK column used by the composite key lookup / deletes on recipients.
CREATE INDEX idx_transfers_recipient ON transfers (recipient_id);
