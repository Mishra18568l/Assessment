require('dotenv').config();
const app = require('./app');
const { initializeDatabase, pool } = require('./config/db');
const { workerLoop, stopWorker } = require('./workers/worker');

async function start() {
  await initializeDatabase();
  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, () => console.log(`Webhook API listening on port ${port}`));
  workerLoop();
  const shutdown = async () => {
    console.log('Shutting down...');
    stopWorker();
    server.close(async () => { await pool.end(); process.exit(0); });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
start().catch(err => { console.error('Startup failed:', err); process.exit(1); });
