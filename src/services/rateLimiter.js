// In-memory token bucket keyed by destination hostname. This protects a single
// running instance; use shared Redis state when scaling to multiple instances.
const buckets = new Map();
const capacity = Number(process.env.RATE_LIMIT_CAPACITY || 5);
const refillPerSecond = Number(process.env.RATE_LIMIT_REFILL_PER_SECOND || 5);

function takeToken(host) {
  const now = Date.now();
  const bucket = buckets.get(host) || { tokens: capacity, updatedAt: now };
  const elapsedSeconds = (now - bucket.updatedAt) / 1000;
  bucket.tokens = Math.min(capacity, bucket.tokens + elapsedSeconds * refillPerSecond);
  bucket.updatedAt = now;
  if (bucket.tokens >= 1) {
    bucket.tokens -= 1;
    buckets.set(host, bucket);
    return { allowed: true, waitMs: 0 };
  }
  const waitMs = Math.ceil((1 - bucket.tokens) / refillPerSecond * 1000);
  buckets.set(host, bucket);
  return { allowed: false, waitMs };
}
module.exports = { takeToken };
