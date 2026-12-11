-- Sample data (fictional people - no real customer data).
-- Dates are relative to now() so the queries in queries.sql always return
-- interesting results, whenever the database is created.
-- Fees follow the rule: 3% of the amount, minimum USD 2.00.

INSERT INTO customers (full_name, email, phone) VALUES
    ('Tendai Moyo',    'tendai.moyo@example.com',    '+263771000001'),  -- id 1
    ('Rutendo Chikore', 'rutendo.chikore@example.com', '+263772000002'),  -- id 2
    ('Farai Ndlovu',   'farai.ndlovu@example.com',   '+263773000003'),  -- id 3
    ('Nyasha Banda',   'nyasha.banda@example.com',   '+263774000004');  -- id 4: never sends

INSERT INTO recipients (customer_id, full_name, phone, country) VALUES
    (1, 'Chipo Moyo',     '+263775000011', 'ZW'),  -- id 1
    (1, 'Tapiwa Moyo',    '+263776000012', 'ZW'),  -- id 2
    (2, 'Kudzai Chikore', '+263777000013', 'ZW'),  -- id 3
    (3, 'Blessing Ndlovu', '+27820000014',  'ZA'),  -- id 4
    (4, 'Simba Banda',    '+263778000015', 'ZW');  -- id 5

INSERT INTO transfers (customer_id, recipient_id, amount, fee, total, status, created_at, updated_at) VALUES
    -- PENDING and older than 1 hour -> appear in query (a)
    (1, 1,  100.00,  3.00,  103.00, 'PENDING',   now() - interval '3 hours',    now() - interval '3 hours'),
    (2, 3,   50.00,  2.00,   52.00, 'PENDING',   now() - interval '26 hours',   now() - interval '26 hours'),
    -- PENDING but recent -> NOT in query (a)
    (3, 4,  250.00,  7.50,  257.50, 'PENDING',   now() - interval '10 minutes', now() - interval '10 minutes'),
    -- Settled transfers
    (1, 2, 1000.00, 30.00, 1030.00, 'PAID',      now() - interval '2 hours',    now() - interval '1 hour'),
    (1, 1,   66.67,  2.00,   68.67, 'PAID',      now() - interval '5 hours',    now() - interval '4 hours'),
    (2, 3,  500.00, 15.00,  515.00, 'PAID',      now() - interval '4 hours',    now() - interval '3 hours'),
    (3, 4,   10.00,  2.00,   12.00, 'FAILED',    now() - interval '6 hours',    now() - interval '5 hours'),
    (2, 3,  120.00,  3.60,  123.60, 'CANCELLED', now() - interval '7 hours',    now() - interval '6 hours'),
    -- Last month -> excluded from the "this month" totals in query (b)
    (1, 1,  300.00,  9.00,  309.00, 'PAID',      now() - interval '40 days',    now() - interval '40 days'),
    (3, 4,  800.00, 24.00,  824.00, 'PAID',      now() - interval '45 days',    now() - interval '45 days'),
    (2, 3,  200.00,  6.00,  206.00, 'FAILED',    now() - interval '50 days',    now() - interval '50 days');
