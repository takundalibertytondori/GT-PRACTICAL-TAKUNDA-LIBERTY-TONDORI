'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const { calculateFee, calculateFeeCents } = require('../src/fee');
const { toCents, formatCents } = require('../src/money');

describe('calculateFee - cases from the brief', () => {
  const cases = [
    // [amount, expected fee]
    [10.0, '2.00'],    // 3% = 0.30   -> minimum 2.00
    [50.0, '2.00'],    // 3% = 1.50   -> minimum 2.00
    [66.67, '2.00'],   // 3% = 2.0001 -> 2.00 (rounded to cents)
    [100.0, '3.00'],   // 3% = 3.00
    [1000.0, '30.00'], // 3% = 30.00
  ];

  for (const [amount, expected] of cases) {
    test(`amount ${amount.toFixed(2)} -> fee ${expected}`, () => {
      assert.equal(calculateFee(amount), expected);
    });
  }
});

describe('calculateFee - edge cases', () => {
  test('minimum-fee boundary: 3% of 66.66 is 1.9998 -> 2.00', () => {
    assert.equal(calculateFee(66.66), '2.00');
  });

  test('just above the boundary: 3% of 66.84 is 2.0052 -> 2.01', () => {
    assert.equal(calculateFee(66.84), '2.01');
  });

  test('rounds half a cent up: 3% of 350.50 = 10.515 -> 10.52', () => {
    assert.equal(calculateFee(350.5), '10.52');
  });

  test('rounds below half a cent down: 3% of 123.45 = 3.7035 -> 3.70', () => {
    assert.equal(calculateFee(123.45), '3.70');
  });

  test('accepts numeric strings', () => {
    assert.equal(calculateFee('100.00'), '3.00');
  });

  test('float-trap amounts are exact: 3% of 1.15 * 1000 (1150.00)', () => {
    // 1.15 * 100 = 114.99999999999999 in JS - our parser avoids that.
    assert.equal(toCents(1.15), 115);
    assert.equal(calculateFee(1150), '34.50');
  });

  test('rejects zero, negative, non-numeric and sub-cent amounts', () => {
    for (const bad of [0, -5, 'abc', NaN, Infinity, null, undefined, 10.005, '']) {
      assert.throws(() => calculateFee(bad), RangeError, `expected ${String(bad)} to throw`);
    }
  });

  test('calculateFeeCents rejects non-integer cents', () => {
    assert.throws(() => calculateFeeCents(10.5), RangeError);
    assert.throws(() => calculateFeeCents(0), RangeError);
  });
});

describe('money helpers', () => {
  test('toCents parses numbers and strings exactly', () => {
    assert.equal(toCents(10), 1000);
    assert.equal(toCents('66.67'), 6667);
    assert.equal(toCents('1000.5'), 100050);
    assert.equal(toCents(0.07), 7);
  });

  test('toCents rejects invalid input', () => {
    for (const bad of ['1e3', '-10', '10.123', '1,000', ' ', true, {}, [], 1e21]) {
      assert.equal(toCents(bad), null, `expected ${JSON.stringify(bad)} to be rejected`);
    }
  });

  test('formatCents always shows 2 decimals', () => {
    assert.equal(formatCents(200), '2.00');
    assert.equal(formatCents(6867), '68.67');
    assert.equal(formatCents(5), '0.05');
  });
});
