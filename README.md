# Distributed Webhook Dispatcher (Node.js)

A take-home implementation of an asynchronous webhook dispatcher using Node.js, Express and PostgreSQL.

## Features
- `POST /api/webhooks/dispatch` validates and persists an event, then returns `202 Accepted` with a job ID.
- PostgreSQL-backed queue; the API does not wait for the receiver HTTP call.
- Background worker with configurable concurrency and polling.
- Retryable failures (timeouts/network errors, HTTP 429 and HTTP 5xx) retry up to 4 total attempts with 2s, 4s and 8s backoff.
- Per-destination-host in-memory token-bucket rate limiter.
- Persistent job status and delivery-attempt history.
- Job lookup, attempts lookup and health endpoint.
- PostgreSQL atomic job claiming with `FOR UPDATE SKIP LOCKED` to avoid two workers claiming the same row.

## Requirements
- Node.js 20+
- Docker Desktop (recommended for local PostgreSQL) or a PostgreSQL 15+ database
- VS Code and Postman (or curl)

## Run in VS Code on Windows
1. Install Node.js LTS (20 or newer) and Docker Desktop.
2. Extract this project ZIP and open the `distributed-webhook-dispatcher-node` folder in VS Code (`File > Open Folder`).
3. Open Terminal > New Terminal.
4. Start PostgreSQL: `docker compose up -d postgres`
5. Copy `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`). The default database URL matches the Docker Compose credentials.
6. Install packages: `npm install`
7. Start development mode: `npm run dev` (or `npm start`).
8. Visit `http://localhost:3000/api/webhooks/health`.

The app creates its tables/indexes automatically at startup from `sql/schema.sql`.

## API

### Dispatch event
`POST http://localhost:3000/api/webhooks/dispatch`

```json
{
  "destinationUrl": "https://httpbin.org/post",
  "eventId": "evt_123456",
  "payload": { "event": "user.signup", "userId": "usr_999" }
}
```

Success response: HTTP `202 Accepted`

```json
{ "status": "queued", "jobId": "<uuid>" }
```

### Check job
`GET /api/webhooks/jobs/:id`

### Get delivery attempts
`GET /api/webhooks/jobs/:id/attempts`

### Health
`GET /api/webhooks/health`

## Test with curl (PowerShell)
```powershell
$body = @{
  destinationUrl = "https://httpbin.org/post"
  eventId = "evt_demo_001"
  payload = @{ event = "user.signup"; userId = "usr_999" }
} | ConvertTo-Json -Depth 10

$response = Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/webhooks/dispatch -ContentType "application/json" -Body $body
$response
Invoke-RestMethod -Uri "http://localhost:3000/api/webhooks/jobs/$($response.jobId)"
Invoke-RestMethod -Uri "http://localhost:3000/api/webhooks/jobs/$($response.jobId)/attempts"
```

## Configuration
See `.env.example`: port, PostgreSQL URL, SSL, polling interval, worker concurrency, timeout, max attempts and token-bucket values.

## Architecture
The Express request handler validates the payload, inserts a `QUEUED` row into PostgreSQL and returns. A separate worker loop claims ready rows atomically using `FOR UPDATE SKIP LOCKED`, sends the HTTP POST and records each attempt. PostgreSQL is the persistent queue and source of truth for job status.

## Important engineering notes / limitations
- This is an educational take-home, not a hardened production system.
- The token bucket is in-memory and applies per process; use Redis for a shared multi-instance limiter.
- URL validation blocks obvious local/private IPv4 hosts, but production SSRF defense must resolve DNS, block all private/link-local/metadata IP ranges, and revalidate redirects to prevent DNS rebinding.
- Receiver delivery is at-least-once, not exactly-once. The receiver should deduplicate using `eventId` / `X-Webhook-Event-Id`.
- A production system should add authentication/signature verification, metrics, dead-letter handling, jitter, and integration tests.
- Use a managed persistent PostgreSQL service for deployment. Do not rely on container-local files for database persistence.

## Deploy
Deploy the Node web service from this GitHub repository on a Node-compatible host. Build command: `npm ci`; start command: `npm start`. Configure `DATABASE_URL` with a managed PostgreSQL connection string, `DB_SSL=true` if required, and `PORT` if the host provides it. After deploy, test the live health and dispatch endpoints. Include the actual public base URL in your submission README.
