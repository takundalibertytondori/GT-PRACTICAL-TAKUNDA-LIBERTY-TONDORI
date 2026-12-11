'use strict';

// Money helpers. All arithmetic is done in integer cents so we never hit
// floating-point errors like 0.1 + 0.2 = 0.30000000000000004.

// A non-negative decimal with at most 2 decimal places, e.g. "10", "66.67", "1000.5".
const AMOUNT_PATTERN = /^\d{1,9}(\.\d{1,2})?$/;

/**
 * Convert a USD amount (number or numeric string) to integer cents.
 * Returns null if the value is not a valid amount with at most 2 decimals.
 *   toCents(66.67)   -> 6667
 *   toCents("10")    -> 1000
 *   toCents(10.005)  -> null (sub-cent precision is rejected, not rounded)
 */
function toCents(value) {
  let text;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    text = String(value); // 66.67 -> "66.67"; 1e21 -> "1e+21" (rejected below)
  } else if (typeof value === 'string') {
    text = value.trim();
  } else {
    return null;
  }

  if (!AMOUNT_PATTERN.test(text)) return null;

  // Split on the decimal point instead of multiplying by 100:
  // 1.15 * 100 = 114.99999999999999 in floating point.
  const [whole, fraction = ''] = text.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

/** Format integer cents as a 2-decimal string: 6867 -> "68.67". */
function formatCents(cents) {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new TypeError(`cents must be a non-negative integer, got ${cents}`);
  }
  const whole = Math.floor(cents / 100);
  const fraction = String(cents % 100).padStart(2, '0');
  return `${whole}.${fraction}`;
}

module.exports = { toCents, formatCents };
