const { randomUUID } = require('node:crypto');
const { pool } = require('../config/db');

async function createJob({ eventId, destinationUrl, destinationHost, payload }) {
  const id = randomUUID();
  const maxAttempts = Number(process.env.MAX_ATTEMPTS || 4);
  const result = await pool.query(
    `INSERT INTO webhook_jobs (id,event_id,destination_url,destination_host,payload,max_attempts)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,status,created_at`,
    [id, eventId, destinationUrl, destinationHost, JSON.stringify(payload), maxAttempts]
  );
  return result.rows[0];
}

async function getJob(id) {
  const result = await pool.query(`SELECT * FROM webhook_jobs WHERE id=$1`, [id]);
  return result.rows[0] || null;
}

async function getAttempts(id) {
  const result = await pool.query(
    `SELECT attempt_number,status,response_code,error_message,duration_ms,attempted_at
     FROM delivery_attempts WHERE job_id=$1 ORDER BY attempt_number`, [id]);
  return result.rows;
}
module.exports = { createJob, getJob, getAttempts };
