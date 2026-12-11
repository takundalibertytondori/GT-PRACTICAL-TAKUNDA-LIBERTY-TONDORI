'use strict';

const { createApp } = require('./app');
const { createPool } = require('./db');

const port = Number(process.env.PORT) || 3000;
const pool = createPool();
const app = createApp({ db: pool });

const server = app.listen(port, () => {
  console.log(`Wiremit transfers API listening on port ${port}`);
});

// Graceful shutdown: `docker stop` sends SIGTERM. Finish in-flight requests,
// then close database connections.
function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref(); // don't hang forever
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
