const { pool } = require('../config/db');
const { takeToken } = require('../services/rateLimiter');

const pollMs = Number(process.env.WORKER_POLL_MS || 500);
const concurrency = Number(process.env.WORKER_CONCURRENCY || 4);
const timeoutMs = Number(process.env.HTTP_TIMEOUT_MS || 10000);
let stopped = false;
let active = 0;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function claimJob() {
  // Atomic claim: safe for multiple worker processes sharing PostgreSQL.
  const result = await pool.query(`
    WITH candidate AS (
      SELECT id FROM webhook_jobs
      WHERE status IN ('QUEUED','RETRYING') AND next_attempt_at <= NOW()
      ORDER BY created_at
      FOR UPDATE SKIP LOCKED LIMIT 1
    )
    UPDATE webhook_jobs j SET status='PROCESSING', updated_at=NOW()
    FROM candidate c WHERE j.id=c.id
    RETURNING j.*
  `);
  return result.rows[0] || null;
}

async function recordAttempt(job, status, responseCode, errorMessage, durationMs) {
  const attemptNumber = job.attempt_count + 1;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`INSERT INTO delivery_attempts(job_id,attempt_number,status,response_code,error_message,duration_ms)
      VALUES($1,$2,$3,$4,$5,$6)`, [job.id, attemptNumber, status, responseCode, errorMessage, durationMs]);
    await client.query(`UPDATE webhook_jobs SET attempt_count=$2,last_response_code=$3,last_error=$4,updated_at=NOW() WHERE id=$1`,
      [job.id, attemptNumber, responseCode, errorMessage]);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally { client.release(); }
}

async function deliver(job) {
  const token = takeToken(job.destination_host);
  if (!token.allowed) {
    await pool.query(`UPDATE webhook_jobs SET status='RETRYING',next_attempt_at=NOW()+($2 * INTERVAL '1 millisecond'),updated_at=NOW() WHERE id=$1`, [job.id, token.waitMs]);
    return;
  }
  const started = Date.now();
  let responseCode = null;
  let errorMessage = null;
  let success = false;
  try {
    const response = await fetch(job.destination_url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-webhook-event-id': job.event_id },
      body: JSON.stringify(job.payload),
      signal: AbortSignal.timeout(timeoutMs)
    });
    responseCode = response.status;
    success = response.status >= 200 && response.status < 300;
    if (!success) errorMessage = `Destination returned HTTP ${response.status}`;
  } catch (err) { errorMessage = err.name === 'TimeoutError' ? 'Request timed out' : err.message; }

  const duration = Date.now() - started;
  await recordAttempt(job, success ? 'SUCCESS' : 'FAILURE', responseCode, errorMessage, duration);
  if (success) {
    await pool.query(`UPDATE webhook_jobs SET status='SUCCESS',next_attempt_at=NOW(),updated_at=NOW() WHERE id=$1`, [job.id]);
    return;
  }

  const retryable = responseCode === null || responseCode === 429 || responseCode >= 500;
  const nextAttemptCount = job.attempt_count + 1;
  if (retryable && nextAttemptCount < job.max_attempts) {
    // First retry waits 2s, then 4s, then 8s.
    const delaySeconds = 2 ** nextAttemptCount;
    await pool.query(`UPDATE webhook_jobs SET status='RETRYING',next_attempt_at=NOW()+($2 * INTERVAL '1 second'),updated_at=NOW() WHERE id=$1`, [job.id, delaySeconds]);
  } else {
    await pool.query(`UPDATE webhook_jobs SET status='FAILED',updated_at=NOW() WHERE id=$1`, [job.id]);
  }
}

async function workerLoop() {
  console.log(`Worker started: concurrency=${concurrency}, poll=${pollMs}ms`);
  while (!stopped) {
    if (active >= concurrency) { await sleep(pollMs); continue; }
    try {
      const job = await claimJob();
      if (!job) { await sleep(pollMs); continue; }
      active++;
      deliver(job).catch(async err => {
        console.error('Worker delivery error:', err);
        await pool.query(`UPDATE webhook_jobs SET status='RETRYING',next_attempt_at=NOW()+INTERVAL '2 seconds',last_error=$2,updated_at=NOW() WHERE id=$1`, [job.id, err.message]).catch(console.error);
      }).finally(() => { active--; });
    } catch (err) { console.error('Worker polling error:', err); await sleep(pollMs); }
  }
}
function stopWorker() { stopped = true; }
module.exports = { workerLoop, stopWorker };
