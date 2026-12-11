'use strict';

const { toCents, formatCents } = require('./money');

// Wiremit fee rule: 3% of the amount, with a minimum fee of USD 2.00.
//
// Bugs fixed from the original Python version:
//   1. `amount * 0.3` is 30%, not 3%                -> rate is 3% (300 basis points)
//   2. `fee == 2` compares instead of assigning,    -> minimum is actually applied
//      so the minimum fee was never applied
//   3. `round(fee)` rounds to whole dollars          -> round to cents
//      (100.00 -> 30 instead of 3.00)
//   4. float arithmetic for money is inexact         -> integer cents
//   5. Python's round() is banker's rounding          -> explicit round-half-up
//      (round(2.5) == 2)
//   6. no input checking                              -> rejects invalid amounts

const FEE_RATE_BASIS_POINTS = 300; // 3.00% (1 basis point = 0.01%)
const MIN_FEE_CENTS = 200;         // USD 2.00

/**
 * Fee in cents for an amount in cents.
 * Rounds to the nearest cent, half a cent up: 3% of 350.50 = 10.515 -> 10.52.
 */
function calculateFeeCents(amountCents) {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new RangeError(`amountCents must be a positive integer, got ${amountCents}`);
  }
  // Integer-only round-half-up: (x * 300 + 5000) / 10000, floored.
  const percentageFee = Math.floor((amountCents * FEE_RATE_BASIS_POINTS + 5000) / 10000);
  return Math.max(percentageFee, MIN_FEE_CENTS);
}

/**
 * Convenience wrapper in dollars: calculateFee(100) -> "3.00".
 * Returns a 2-decimal string, because a number like 3 hides that it is money.
 */
function calculateFee(amount) {
  const cents = toCents(amount);
  if (cents === null || cents === 0) {
    throw new RangeError(`amount must be a positive number with at most 2 decimals, got ${amount}`);
  }
  return formatCents(calculateFeeCents(cents));
}

module.exports = { calculateFee, calculateFeeCents, FEE_RATE_BASIS_POINTS, MIN_FEE_CENTS };
