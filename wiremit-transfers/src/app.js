'use strict';

const express = require('express');
const { ApiError, badRequest, notFound } = require('./errors');
const { createRepository } = require('./repository');
const { transfersRouter } = require('./routes/transfers');
const { customersRouter } = require('./routes/customers');

/**
 * Build the Express app. The database is passed in rather than imported, so
 * tests can give it a test database, or a fake one that is "down".
 * Express 5 forwards errors thrown in async handlers to the error handler.
 */
function createApp({ db, logger = console }) {
  const repo = createRepository(db);
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));

  app.get('/health', async (req, res) => {
    try {
      await repo.ping();
      res.json({ status: 'ok' });
    } catch (err) {
      logger.error('Health check failed: database unreachable:', err.message);
      res.status(503).json({ status: 'error', message: 'Database is unreachable' });
    }
  });

  app.use('/transfers', transfersRouter(repo));
  app.use('/customers', customersRouter(repo));

  // Unknown route.
  app.use((req, res, next) => {
    next(notFound(`Route ${req.method} ${req.path} not found`));
  });

  // Central error handler: one consistent JSON error shape for everything.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const apiError = toApiError(err);
    if (apiError.status >= 500) {
      logger.error(`${req.method} ${req.originalUrl} failed:`, err);
    }
    res.status(apiError.status).json(apiError);
  });

  return app;
}

/** Map any thrown error to an ApiError. Unknown errors become a generic 500. */
function toApiError(err) {
  if (err instanceof ApiError) return err;

  // Errors raised by express.json() for bad request bodies.
  if (err.type === 'entity.parse.failed') {
    return badRequest('INVALID_JSON', 'Request body is not valid JSON');
  }
  if (err.type === 'entity.too.large') {
    return new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }

  // Postgres constraint violations - a safety net in case data changed between
  // our checks and the INSERT (e.g. the recipient was deleted meanwhile).
  if (err.code === '23503') {
    return badRequest('INVALID_REFERENCE', 'Customer or recipient does not exist');
  }
  if (err.code === '23514') {
    return badRequest('CONSTRAINT_VIOLATION', 'The transfer breaks a business rule');
  }

  // Never leak internal details (SQL, stack traces) to the client.
  return new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later.');
}

module.exports = { createApp };
