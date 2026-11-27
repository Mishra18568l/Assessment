# Distributed Webhook Dispatcher (Node.js)

An asynchronous webhook dispatcher built using Node.js, Express and PostgreSQL. It accepts webhook events, persists jobs, and delivers them asynchronously using a background worker with retry handling and rate limiting.

## Live Deployment

**Public API Base URL:** https://webhook-dispatcher-api-32d7.onrender.com

**Health Check:** https://webhook-dispatcher-api-32d7.onrender.com/api/webhooks/health

## Features

- `POST /api/webhooks/dispatch` validates and persists an event, then returns `202 Accepted` with a job ID.
- PostgreSQL-backed persistent job queue.
- Asynchronous background worker with configurable concurrency and polling.
- Retryable failures (timeouts, network errors, HTTP 429 and HTTP 5xx).
- Up to 4 total delivery attempts with exponential backoff of approximately 2s, 4s and 8s.
- Per-destination-host in-memory token-bucket rate limiter.
- Persistent job status and delivery-attempt history.
- Job lookup, attempt-history lookup and health endpoint.
- Atomic job claiming using PostgreSQL `FOR UPDATE SKIP LOCKED`.

## Technology Stack

- Node.js 20+
- Express
- PostgreSQL
- Docker
- HTTP client with timeout handling

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/webhooks/dispatch` | Submit a webhook job |
| GET | `/api/webhooks/jobs/:id` | Get job status |
| GET | `/api/webhooks/jobs/:id/attempts` | Get delivery attempts |
| GET | `/api/webhooks/health` | Health check |

## Test the Live API

### 1. Health Check

```bash
curl https://webhook-dispatcher-api-32d7.onrender.com/api/webhooks/health
```

### 2. Dispatch a Webhook

```bash
curl -X POST https://webhook-dispatcher-api-32d7.onrender.com/api/webhooks/dispatch \
-H "Content-Type: application/json" \
-d '{
  "destinationUrl": "https://httpbin.org/post",
  "eventId": "evt_demo_001",
  "payload": {
    "event": "user.signup",
    "userId": "usr_999"
  }
}'
```

Expected response: HTTP `202 Accepted`

```json
{
  "status": "queued",
  "jobId": "<generated-uuid>"
}
```

### 3. Check Job Status

Replace `<JOB_ID>` with the ID returned by the dispatch endpoint.

```bash
curl https://webhook-dispatcher-api-32d7.onrender.com/api/webhooks/jobs/<JOB_ID>
```

### 4. Check Delivery Attempts

```bash
curl https://webhook-dispatcher-api-32d7.onrender.com/api/webhooks/jobs/<JOB_ID>/attempts
```

## Run Locally

### Requirements

- Node.js 20+
- Docker Desktop or PostgreSQL 15+
- VS Code and Postman (or curl)

### Setup

1. Clone the repository.
2. Open the project folder in VS Code.
3. Start PostgreSQL:

```bash
docker compose up -d postgres
```

4. Create your environment file:

```powershell
Copy-Item .env.example .env
```

5. Install dependencies:

```bash
npm install
```

6. Start the application:

```bash
npm run dev
```

Alternatively:

```bash
npm start
```

7. Visit:

`http://localhost:3000/api/webhooks/health`

The application creates its database tables and indexes automatically at startup using `sql/schema.sql`.

## Architecture

The Express request handler validates the incoming payload, inserts a `QUEUED` job into PostgreSQL and immediately returns a response.

A separate background worker claims ready jobs atomically using `FOR UPDATE SKIP LOCKED`, sends the HTTP POST request to the destination and records every delivery attempt.

PostgreSQL acts as the persistent queue and source of truth for job status.

## Configuration

See `.env.example` for configuration options, including:

- Server port
- PostgreSQL connection URL
- SSL configuration
- Worker concurrency
- Polling interval
- HTTP timeout
- Maximum attempts
- Token-bucket rate-limiter settings

## Engineering Considerations and Limitations

- This is an educational take-home implementation, not a fully hardened production system.
- The token bucket is in-memory and applies per process. Redis would be appropriate for shared rate limiting across multiple instances.
- URL validation blocks obvious local/private IPv4 hosts. Production SSRF protection should additionally resolve DNS, block private, link-local and metadata IP ranges, and revalidate redirects to prevent DNS rebinding.
- Delivery is at-least-once, not exactly-once. Receivers should deduplicate using `eventId` or `X-Webhook-Event-Id`.
- A production implementation should additionally include authentication/signature verification, metrics, dead-letter handling, jitter and integration tests.

## Deployment

The application is deployed on Render with a managed PostgreSQL database.

- Build command: `npm ci`
- Start command: `npm start`
- Environment: `DATABASE_URL` configured with the managed PostgreSQL connection string.

**Live URL:** https://webhook-dispatcher-api-32d7.onrender.com
