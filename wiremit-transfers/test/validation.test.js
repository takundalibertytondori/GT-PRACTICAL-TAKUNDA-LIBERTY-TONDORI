'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const { parseIdParam, validateCreateTransfer, parseStatusFilter } = require('../src/validation');
const { ApiError } = require('../src/errors');

const isBadRequest = (code) => (err) => err instanceof ApiError && err.status === 400 && err.code === code;

describe('validateCreateTransfer', () => {
  test('returns parsed values for a valid body', () => {
    assert.deepEqual(
      validateCreateTransfer({ customerId: 1, recipientId: 2, amount: '150.50' }),
      { customerId: 1, recipientId: 2, amountCents: 15050 },
    );
  });

  test('rejects non-object bodies', () => {
    for (const body of [null, undefined, 'text', 42, [1, 2]]) {
      assert.throws(() => validateCreateTransfer(body), isBadRequest('VALIDATION_ERROR'));
    }
  });

  test('amount boundaries are inclusive', () => {
    assert.equal(validateCreateTransfer({ customerId: 1, recipientId: 1, amount: 10 }).amountCents, 1000);
    assert.equal(validateCreateTransfer({ customerId: 1, recipientId: 1, amount: 1000 }).amountCents, 100000);
    assert.throws(() => validateCreateTransfer({ customerId: 1, recipientId: 1, amount: 9.99 }));
    assert.throws(() => validateCreateTransfer({ customerId: 1, recipientId: 1, amount: 1000.01 }));
  });
});

describe('parseIdParam', () => {
  test('accepts plain positive integers', () => {
    assert.equal(parseIdParam('42'), 42);
  });

  test('rejects everything else', () => {
    for (const raw of ['0', '-1', '1.5', '1e3', 'abc', '', '9999999999999999']) {
      assert.throws(() => parseIdParam(raw), isBadRequest('INVALID_ID'), raw);
    }
  });
});

describe('parseStatusFilter', () => {
  test('is optional and case-insensitive', () => {
    assert.equal(parseStatusFilter(undefined), undefined);
    assert.equal(parseStatusFilter('pending'), 'PENDING');
    assert.equal(parseStatusFilter(' Cancelled '), 'CANCELLED');
  });

  test('rejects unknown values and repeated parameters', () => {
    assert.throws(() => parseStatusFilter('DONE'), isBadRequest('INVALID_STATUS'));
    assert.throws(() => parseStatusFilter(['PAID', 'FAILED']), isBadRequest('INVALID_STATUS'));
  });
});
