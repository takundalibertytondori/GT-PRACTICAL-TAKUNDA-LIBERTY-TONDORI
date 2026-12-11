'use strict';

const express = require('express');
const { badRequest, notFound, conflict } = require('../errors');
const { parseIdParam, validateCreateTransfer } = require('../validation');
const { calculateFeeCents } = require('../fee');
const { formatCents } = require('../money');

function transfersRouter(repo) {
  const router = express.Router();

  // POST /transfers - create a PENDING transfer.
  router.post('/', async (req, res) => {
    const { customerId, recipientId, amountCents } = validateCreateTransfer(req.body);

    if (!(await repo.customerExists(customerId))) {
      throw badRequest('CUSTOMER_NOT_FOUND', `Customer ${customerId} does not exist`);
    }
    // Same message whether the recipient doesn't exist or belongs to someone
    // else, so the API never reveals other customers' recipients.
    if (!(await repo.recipientBelongsToCustomer(recipientId, customerId))) {
      throw badRequest(
        'RECIPIENT_NOT_FOUND',
        `Recipient ${recipientId} is not a saved recipient of customer ${customerId}`,
      );
    }

    const feeCents = calculateFeeCents(amountCents);
    const transfer = await repo.insertTransfer({
      customerId,
      recipientId,
      amount: formatCents(amountCents),
      fee: formatCents(feeCents),
      total: formatCents(amountCents + feeCents),
    });

    res.status(201).location(`/transfers/${transfer.id}`).json(transfer);
  });

  // GET /transfers/:id
  router.get('/:id', async (req, res) => {
    const id = parseIdParam(req.params.id);
    const transfer = await repo.findTransfer(id);
    if (!transfer) throw notFound(`Transfer ${id} not found`);
    res.json(transfer);
  });

  // PATCH /transfers/:id/cancel - only PENDING transfers can be cancelled.
  router.patch('/:id/cancel', async (req, res) => {
    const id = parseIdParam(req.params.id);

    const cancelled = await repo.cancelPendingTransfer(id);
    if (cancelled) return res.json(cancelled);

    // Nothing was updated: work out why, for a precise error.
    const existing = await repo.findTransfer(id);
    if (!existing) throw notFound(`Transfer ${id} not found`);
    throw conflict(
      'TRANSFER_NOT_PENDING',
      `Transfer ${id} cannot be cancelled because its status is ${existing.status}; only PENDING transfers can be cancelled`,
    );
  });

  return router;
}

module.exports = { transfersRouter };
