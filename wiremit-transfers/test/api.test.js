'use strict';

// API tests: real HTTP requests (supertest) against the app, backed by a real
// PostgreSQL test database that is reset before every test.
//
// Sample data (db/seed.sql) used below:
//   customer 1 (Tendai)  -> recipients 1, 2; transfers 1 (PENDING), 4, 5, 9 (PAID)
//   customer 2 (Rutendo) -> recipient 3;     transfers 2 (PENDING), 6, 8, 11
//   customer 3 (Farai)   -> recipient 4
//   customer 4 (Nyasha)  -> recipient 5;     no transfers

const { test, describe, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { createApp } = require('../src/app');
const { createTestPool, resetDatabase } = require('./helpers/testDb');

const silentLogger = { error() {} };

let pool;
let app;

before(async () => {
  pool = await createTestPool();
  app = createApp({ db: pool, logger: silentLogger });
});

beforeEach(async () => {
  await resetDatabase(pool);
});

after(async () => {
  await pool.end();
});

/** Assert a standard error response and return its error object. */
function expectError(res, status, code) {
  assert.equal(res.status, status, `expected ${status}, got ${res.status}: ${JSON.stringify(res.body)}`);
  assert.equal(res.body.error.code, code);
  assert.equal(typeof res.body.error.message, 'string');
  return res.body.error;
}

describe('GET /health', () => {
  test('returns {"status":"ok"} when the database is reachable', async () => {
    const res = await request(app).get('/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: 'ok' });
  });

  test('returns 503 when the database cannot be reached', async () => {
    const downDb = { query: async () => { throw new Error('connect ECONNREFUSED'); } };
    const res = await request(createApp({ db: downDb, logger: silentLogger })).get('/health');
    assert.equal(res.status, 503);
    assert.equal(res.body.status, 'error');
  });
});

describe('POST /transfers', () => {
  test('creates a PENDING transfer with fee and total, returns 201', async () => {
    const res = await request(app)
      .post('/transfers')
      .send({ customerId: 1, recipientId: 2, amount: 100 });

    assert.equal(res.status, 201);
    assert.equal(res.headers.location, `/transfers/${res.body.id}`);
    assert.equal(res.body.customerId, 1);
    assert.equal(res.body.recipientId, 2);
    assert.equal(res.body.amount, '100.00');
    assert.equal(res.body.fee, '3.00');
    assert.equal(res.body.total, '103.00');
    assert.equal(res.body.currency, 'USD');
    assert.equal(res.body.status, 'PENDING');
    assert.ok(!Number.isNaN(Date.parse(res.body.createdAt)));

    // It was really saved.
    const { rows } = await pool.query('SELECT amount, fee, total, status FROM transfers WHERE id = $1', [res.body.id]);
    assert.deepEqual(rows[0], { amount: '100.00', fee: '3.00', total: '103.00', status: 'PENDING' });
  });

  test('applies the USD 2.00 minimum fee', async () => {
    const res = await request(app).post('/transfers').send({ customerId: 1, recipientId: 1, amount: 50 });
    assert.equal(res.status, 201);
    assert.equal(res.body.fee, '2.00');
    assert.equal(res.body.total, '52.00');
  });

  test('accepts the boundaries 10.00 and 1000.00, and amounts as strings', async () => {
    for (const [amount, total] of [[10, '12.00'], [1000, '1030.00'], ['66.67', '68.67']]) {
      const res = await request(app).post('/transfers').send({ customerId: 1, recipientId: 1, amount });
      assert.equal(res.status, 201, `amount ${amount}`);
      assert.equal(res.body.total, total);
    }
  });

  test('rejects amounts outside 10 - 1000 with 400', async () => {
    for (const amount of [9.99, 1000.01, 0, -50, 5000]) {
      const res = await request(app).post('/transfers').send({ customerId: 1, recipientId: 1, amount });
      const error = expectError(res, 400, 'VALIDATION_ERROR');
      assert.deepEqual(error.details, [{ field: 'amount', message: 'amount must be between 10.00 and 1000.00 USD' }]);
    }
  });

  test('rejects badly formatted amounts with 400', async () => {
    for (const amount of ['abc', 10.555, '1e3', true, { value: 10 }]) {
      const res = await request(app).post('/transfers').send({ customerId: 1, recipientId: 1, amount });
      const error = expectError(res, 400, 'VALIDATION_ERROR');
      assert.equal(error.details[0].field, 'amount');
    }
  });

  test('reports every missing field at once', async () => {
    const res = await request(app).post('/transfers').send({});
    const error = expectError(res, 400, 'VALIDATION_ERROR');
    assert.deepEqual(error.details.map((d) => d.field), ['customerId', 'recipientId', 'amount']);
  });

  test('rejects ids that are not positive integers', async () => {
    const res = await request(app).post('/transfers').send({ customerId: '1', recipientId: 1.5, amount: 100 });
    const error = expectError(res, 400, 'VALIDATION_ERROR');
    assert.deepEqual(error.details.map((d) => d.field), ['customerId', 'recipientId']);
  });

  test('rejects a customer that does not exist', async () => {
    const res = await request(app).post('/transfers').send({ customerId: 999, recipientId: 1, amount: 100 });
    expectError(res, 400, 'CUSTOMER_NOT_FOUND');
  });

  test("rejects a recipient that belongs to a different customer", async () => {
    // Recipient 3 belongs to customer 2, not customer 1.
    const res = await request(app).post('/transfers').send({ customerId: 1, recipientId: 3, amount: 100 });
    expectError(res, 400, 'RECIPIENT_NOT_FOUND');
  });

  test('rejects a recipient that does not exist', async () => {
    const res = await request(app).post('/transfers').send({ customerId: 1, recipientId: 999, amount: 100 });
    expectError(res, 400, 'RECIPIENT_NOT_FOUND');
  });

  test('rejects malformed JSON and non-object bodies', async () => {
    const malformed = await request(app)
      .post('/transfers')
      .set('Content-Type', 'application/json')
      .send('{"customerId": 1,');
    expectError(malformed, 400, 'INVALID_JSON');

    const array = await request(app).post('/transfers').send([1, 2, 100]);
    expectError(array, 400, 'VALIDATION_ERROR');
  });

  test('does not save anything when the input is invalid', async () => {
    const before = await pool.query('SELECT count(*)::int AS n FROM transfers');
    await request(app).post('/transfers').send({ customerId: 1, recipientId: 3, amount: 100 });
    await request(app).post('/transfers').send({ customerId: 1, recipientId: 1, amount: 5 });
    const afterCount = await pool.query('SELECT count(*)::int AS n FROM transfers');
    assert.equal(afterCount.rows[0].n, before.rows[0].n);
  });
});

describe('GET /transfers/:id', () => {
  test('returns the transfer', async () => {
    const res = await request(app).get('/transfers/4');
    assert.equal(res.status, 200);
    assert.equal(res.body.id, 4);
    assert.equal(res.body.amount, '1000.00');
    assert.equal(res.body.fee, '30.00');
    assert.equal(res.body.status, 'PAID');
  });

  test('returns 404 when the transfer does not exist', async () => {
    expectError(await request(app).get('/transfers/99999'), 404, 'NOT_FOUND');
  });

  test('returns 400 for an id that is not a number', async () => {
    for (const id of ['abc', '-1', '1.5', '0']) {
      expectError(await request(app).get(`/transfers/${id}`), 400, 'INVALID_ID');
    }
  });
});

describe('PATCH /transfers/:id/cancel', () => {
  test('cancels a PENDING transfer', async () => {
    const res = await request(app).patch('/transfers/1/cancel');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'CANCELLED');
    assert.ok(Date.parse(res.body.updatedAt) >= Date.parse(res.body.createdAt));

    const { rows } = await pool.query('SELECT status FROM transfers WHERE id = 1');
    assert.equal(rows[0].status, 'CANCELLED');
  });

  test('returns 409 when cancelling twice', async () => {
    await request(app).patch('/transfers/1/cancel').expect(200);
    const error = expectError(await request(app).patch('/transfers/1/cancel'), 409, 'TRANSFER_NOT_PENDING');
    assert.match(error.message, /CANCELLED/);
  });

  test('returns 409 for PAID and FAILED transfers, and leaves them unchanged', async () => {
    for (const [id, status] of [[4, 'PAID'], [7, 'FAILED']]) {
      const error = expectError(await request(app).patch(`/transfers/${id}/cancel`), 409, 'TRANSFER_NOT_PENDING');
      assert.match(error.message, new RegExp(status));
      const { rows } = await pool.query('SELECT status FROM transfers WHERE id = $1', [id]);
      assert.equal(rows[0].status, status);
    }
  });

  test('only one of two simultaneous cancels succeeds', async () => {
    const results = await Promise.all([
      request(app).patch('/transfers/2/cancel'),
      request(app).patch('/transfers/2/cancel'),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  });

  test('returns 404 when the transfer does not exist', async () => {
    expectError(await request(app).patch('/transfers/99999/cancel'), 404, 'NOT_FOUND');
  });
});

describe('GET /customers/:id/transfers', () => {
  test("lists the customer's transfers, newest first", async () => {
    const res = await request(app).get('/customers/1/transfers');
    assert.equal(res.status, 200);
    assert.equal(res.body.customerId, 1);
    assert.equal(res.body.count, 4);
    assert.ok(res.body.transfers.every((t) => t.customerId === 1));

    const times = res.body.transfers.map((t) => Date.parse(t.createdAt));
    assert.deepEqual(times, [...times].sort((a, b) => b - a));
  });

  test('a newly created transfer appears first', async () => {
    const created = await request(app).post('/transfers').send({ customerId: 1, recipientId: 1, amount: 20 });
    const res = await request(app).get('/customers/1/transfers');
    assert.equal(res.body.transfers[0].id, created.body.id);
  });

  test('filters by ?status= (case-insensitive)', async () => {
    const res = await request(app).get('/customers/1/transfers?status=paid');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'PAID');
    assert.equal(res.body.count, 3);
    assert.ok(res.body.transfers.every((t) => t.status === 'PAID'));
  });

  test('returns 400 for an unknown status', async () => {
    expectError(await request(app).get('/customers/1/transfers?status=DONE'), 400, 'INVALID_STATUS');
  });

  test('returns an empty list for a customer with no transfers', async () => {
    const res = await request(app).get('/customers/4/transfers');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.transfers, []);
  });

  test('returns 404 for an unknown customer', async () => {
    expectError(await request(app).get('/customers/999/transfers'), 404, 'NOT_FOUND');
  });
});

describe('unknown routes', () => {
  test('return a JSON 404', async () => {
    expectError(await request(app).get('/nope'), 404, 'NOT_FOUND');
  });
});
