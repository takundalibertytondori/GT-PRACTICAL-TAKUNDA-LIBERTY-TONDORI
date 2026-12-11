'use strict';

const express = require('express');
const { notFound } = require('../errors');
const { parseIdParam, parseStatusFilter } = require('../validation');

function customersRouter(repo) {
  const router = express.Router();

  // GET /customers/:id/transfers?status=PENDING - newest first.
  router.get('/:id/transfers', async (req, res) => {
    const customerId = parseIdParam(req.params.id);
    const status = parseStatusFilter(req.query.status);

    // 404 for an unknown customer, so it isn't confused with "no transfers yet" ([]).
    if (!(await repo.customerExists(customerId))) {
      throw notFound(`Customer ${customerId} not found`);
    }

    const transfers = await repo.listCustomerTransfers(customerId, status);
    res.json({ customerId, status: status ?? null, count: transfers.length, transfers });
  });

  return router;
}

module.exports = { customersRouter };
