'use strict';

const { badRequest } = require('./errors');
const { toCents } = require('./money');

const MIN_AMOUNT_CENTS = 10_00;   // USD 10.00
const MAX_AMOUNT_CENTS = 1000_00; // USD 1,000.00

const STATUSES = Object.freeze(['PENDING', 'PAID', 'FAILED', 'CANCELLED']);

const isPositiveInteger = (value) => Number.isSafeInteger(value) && value > 0;

/**
 * Parse an id from the URL path, e.g. /transfers/42.
 * Only plain digits are accepted ("42"), not "4.2", "-1", "1e3" or "abc".
 */
function parseIdParam(raw, name = 'id') {
  const id = /^\d{1,15}$/.test(raw) ? Number(raw) : NaN;
  if (!isPositiveInteger(id)) {
    throw badRequest('INVALID_ID', `${name} must be a positive integer, got "${raw}"`);
  }
  return id;
}

/**
 * Validate the POST /transfers body. Collects every problem at once so the
 * client can fix them all in one go, instead of one error per request.
 * Returns { customerId, recipientId, amountCents }.
 */
function validateCreateTransfer(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('VALIDATION_ERROR', 'Request body must be a JSON object');
  }

  const { customerId, recipientId, amount } = body;
  const details = [];

  if (customerId === undefined) {
    details.push({ field: 'customerId', message: 'customerId is required' });
  } else if (!isPositiveInteger(customerId)) {
    details.push({ field: 'customerId', message: 'customerId must be a positive integer' });
  }

  if (recipientId === undefined) {
    details.push({ field: 'recipientId', message: 'recipientId is required' });
  } else if (!isPositiveInteger(recipientId)) {
    details.push({ field: 'recipientId', message: 'recipientId must be a positive integer' });
  }

  let amountCents = null;
  if (amount === undefined || amount === null || amount === '') {
    details.push({ field: 'amount', message: 'amount is required' });
  } else {
    amountCents = toCents(amount);
    const isNegativeNumber = typeof amount === 'number' && Number.isFinite(amount) && amount < 0;
    if (amountCents === null && !isNegativeNumber) {
      details.push({
        field: 'amount',
        message: 'amount must be a number with at most 2 decimal places, e.g. 150.00',
      });
    } else if (isNegativeNumber || amountCents < MIN_AMOUNT_CENTS || amountCents > MAX_AMOUNT_CENTS) {
      details.push({ field: 'amount', message: 'amount must be between 10.00 and 1000.00 USD' });
    }
  }

  if (details.length > 0) {
    const message = details.map((d) => d.message).join('; ');
    throw badRequest('VALIDATION_ERROR', message, details);
  }

  return { customerId, recipientId, amountCents };
}

/** Parse the optional ?status= filter. Case-insensitive; undefined means "all". */
function parseStatusFilter(raw) {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string') {
    throw badRequest('INVALID_STATUS', 'status must be given once, e.g. ?status=PENDING');
  }
  const status = raw.trim().toUpperCase();
  if (!STATUSES.includes(status)) {
    throw badRequest('INVALID_STATUS', `status must be one of ${STATUSES.join(', ')}; got "${raw}"`);
  }
  return status;
}

module.exports = {
  parseIdParam,
  validateCreateTransfer,
  parseStatusFilter,
  STATUSES,
  MIN_AMOUNT_CENTS,
  MAX_AMOUNT_CENTS,
};
