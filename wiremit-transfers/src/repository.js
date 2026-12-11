'use strict';

// All SQL lives here. Every query is parameterised ($1, $2, ...) so user
// input is never concatenated into SQL - no SQL injection.

const TRANSFER_COLUMNS = `
  id, customer_id, recipient_id, amount, fee, total, status, created_at, updated_at
`;

/** Turn a database row into the JSON shape the API returns. */
function toTransfer(row) {
  return {
    id: Number(row.id), // BIGINT arrives as a string from pg; ids here are far below 2^53
    customerId: Number(row.customer_id),
    recipientId: Number(row.recipient_id),
    currency: 'USD',
    amount: row.amount, // NUMERIC arrives as a string, e.g. "100.00" - kept exact
    fee: row.fee,
    total: row.total,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function createRepository(db) {
  return {
    async ping() {
      await db.query('SELECT 1');
    },

    async customerExists(customerId) {
      const { rowCount } = await db.query('SELECT 1 FROM customers WHERE id = $1', [customerId]);
      return rowCount > 0;
    },

    async recipientBelongsToCustomer(recipientId, customerId) {
      const { rowCount } = await db.query(
        'SELECT 1 FROM recipients WHERE id = $1 AND customer_id = $2',
        [recipientId, customerId],
      );
      return rowCount > 0;
    },

    /** Amounts are passed as exact decimal strings ("103.00"), never floats. */
    async insertTransfer({ customerId, recipientId, amount, fee, total }) {
      const { rows } = await db.query(
        `INSERT INTO transfers (customer_id, recipient_id, amount, fee, total, status)
         VALUES ($1, $2, $3, $4, $5, 'PENDING')
         RETURNING ${TRANSFER_COLUMNS}`,
        [customerId, recipientId, amount, fee, total],
      );
      return toTransfer(rows[0]);
    },

    async findTransfer(id) {
      const { rows } = await db.query(`SELECT ${TRANSFER_COLUMNS} FROM transfers WHERE id = $1`, [id]);
      return rows[0] ? toTransfer(rows[0]) : null;
    },

    /**
     * Cancel in ONE atomic statement: the WHERE status = 'PENDING' check and
     * the update happen together, so two simultaneous requests (or a cancel
     * racing a payment) can never both succeed.
     * Returns the cancelled transfer, or null if no PENDING transfer matched.
     */
    async cancelPendingTransfer(id) {
      const { rows } = await db.query(
        `UPDATE transfers
            SET status = 'CANCELLED', updated_at = now()
          WHERE id = $1 AND status = 'PENDING'
          RETURNING ${TRANSFER_COLUMNS}`,
        [id],
      );
      return rows[0] ? toTransfer(rows[0]) : null;
    },

    async listCustomerTransfers(customerId, status) {
      const params = [customerId];
      let sql = `SELECT ${TRANSFER_COLUMNS} FROM transfers WHERE customer_id = $1`;
      if (status) {
        params.push(status);
        sql += ' AND status = $2';
      }
      // id breaks ties between transfers created in the same instant.
      sql += ' ORDER BY created_at DESC, id DESC';
      const { rows } = await db.query(sql, params);
      return rows.map(toTransfer);
    },
  };
}

module.exports = { createRepository };
