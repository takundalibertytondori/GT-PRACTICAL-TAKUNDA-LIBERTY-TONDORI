'use strict';

// Test database helper. API tests run against a REAL PostgreSQL database
// (not mocks), reset to the schema + sample data before every test.

const fs = require('node:fs');
const path = require('node:path');
const { Client, Pool } = require('pg');

const DB_DIR = path.join(__dirname, '..', '..', 'db');
const SCHEMA_SQL = fs.readFileSync(path.join(DB_DIR, 'schema.sql'), 'utf8');
const SEED_SQL = fs.readFileSync(path.join(DB_DIR, 'seed.sql'), 'utf8');

const TEST_DB = process.env.PGDATABASE || 'wiremit_test';

// The reset drops every table, so refuse to touch a database that doesn't
// look like a test database.
if (!/test/i.test(TEST_DB)) {
  throw new Error(`Refusing to run tests against "${TEST_DB}": the database name must contain "test"`);
}

/** Create the test database if it doesn't exist yet (handy when running locally). */
async function ensureDatabase() {
  const admin = new Client({ database: process.env.PG_ADMIN_DATABASE || 'postgres' });
  await admin.connect();
  try {
    const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [TEST_DB]);
    if (rowCount === 0) await admin.query(`CREATE DATABASE "${TEST_DB}"`);
  } finally {
    await admin.end();
  }
}

async function createTestPool() {
  await ensureDatabase();
  return new Pool({ database: TEST_DB, max: 5 });
}

async function resetDatabase(pool) {
  // client_min_messages hides the "table does not exist, skipping" notices.
  await pool.query(`SET client_min_messages = warning; ${SCHEMA_SQL} ${SEED_SQL}`);
}

module.exports = { createTestPool, resetDatabase };
