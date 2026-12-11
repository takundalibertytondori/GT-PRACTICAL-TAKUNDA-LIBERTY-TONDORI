'use strict';

const { Pool } = require('pg');

/**
 * Connection pool configured ONLY from environment variables:
 *   DATABASE_URL (optional), or the standard PGHOST, PGPORT, PGUSER,
 *   PGPASSWORD and PGDATABASE variables, which pg reads automatically.
 * No credentials are hard-coded.
 */
function createPool(env = process.env) {
  const pool = new Pool({
    connectionString: env.DATABASE_URL || undefined,
    max: Number(env.PG_POOL_MAX) || 10,
    connectionTimeoutMillis: 5_000, // fail fast (e.g. /health) if the DB is down
    idleTimeoutMillis: 30_000,
  });

  // An idle client losing its connection must not crash the process.
  pool.on('error', (err) => console.error('Unexpected database pool error:', err.message));

  return pool;
}

module.exports = { createPool };
