# URL Shortener — Integration Guide

This doc explains what each component does, how to run the whole thing locally, and what the DevOps stack would deploy if you chose to run `npx cdk deploy`.

The locked API contract and shared decisions live in [`PLAN.md`](./PLAN.md). Specialist summaries are at the bottom of [`LOG.md`](./LOG.md).

---

## What each component does

### `output/frontend/` — React + TypeScript + Vite SPA
- Single page, no router. Form with URL input + **Shorten** button.
- Client-side validation mirrors the BE rules: must parse via `new URL()`, protocol must be `http:` or `https:`.
- Calls `POST /api/shorten` and renders an inline success box with the returned `shortUrl` and a click-to-copy button.
- Maintains a recents list (last 20, newest first) in `localStorage` under the key `urlShortener.recent`. Item shape: `{ code, shortUrl, originalUrl, createdAt }`. `createdAt` is set client-side at the moment of a successful shorten because the locked POST response does not include it.
- Honest loading / error / empty states. Strict TypeScript.
- Backend URL via `VITE_API_BASE_URL` (default `http://localhost:3001`).

### `output/backend/` — Node + Express + TypeScript
- Three routes, in this order (route order matters — `/:code` is a catch-all):
  - `POST /api/shorten` → 201 `{ code, shortUrl, originalUrl }` / 400 invalid / 409 collision-after-5-retries
  - `GET /api/links/:code` → 200 `{ code, originalUrl, createdAt }` / 400 bad code / 404 unknown
  - `GET /:code` → 302 to `originalUrl` / 404
- Storage: in-memory `Map<string, { originalUrl, createdAt }>`. Data is lost on every process restart — this is intentional per spec; production would use the DynamoDB table provisioned by the CDK stack.
- Short codes: 7 chars from `[a-zA-Z0-9]`, generated via `crypto.randomBytes` with rejection sampling to eliminate modulo bias.
- CORS: any localhost origin allowed (dev only).
- Two entry points share the same Express app (`src/app.ts`):
  - `src/server.ts` — local dev / `npm run start` listener.
  - `src/lambda.ts` — wraps the app with `serverless-http` and exports `handler` for AWS Lambda. After `npm run build`, `dist/lambda.js` is the artifact the CDK stack uploads.

### `output/infra/` — AWS CDK TypeScript app
- Stack: `UrlShortenerStack` in `eu-west-1`. Every resource tagged `Project=multi-agent-swe-poc`.
- Resources:
  - **Lambda** `UrlShortenerApi` — `nodejs20.x` on `arm64`, asset from `../backend/dist`, handler `lambda.handler`.
  - **API Gateway HTTP API** — catch-all (`/{proxy+}` + `/`) → Lambda integration. Express handles path-based dispatch inside the function.
  - **DynamoDB** table `UrlShortenerLinks` — on-demand, PK `code` (S). Provisioned but **not yet wired up** to the BE (PoC limitation).
  - **S3 bucket** for FE assets — `BlockPublicAccess.BLOCK_ALL`, OAC-only access.
  - **CloudFront distribution** — Origin Access Control to the S3 bucket; serves the SPA, with `403`/`404` rewritten to `/index.html` (SPA fallback).
- IAM: least-privilege — Lambda role gets `dynamodb:GetItem`/`PutItem`/`Query` scoped to the exact table ARN.
- Stack outputs: table name, API URL, CloudFront URL, S3 bucket name, CloudFront distribution ID.

---

## Running locally

Open two terminals — one for the backend, one for the frontend. They need to be on different ports (BE 3001, FE 5173).

### 1. Backend — port 3001

```bash
cd output/backend
npm install
npm run dev
```

This starts Express via `tsx watch src/server.ts`. You should see `Listening on http://localhost:3001`. Quick smoke check:

```bash
curl -X POST http://localhost:3001/api/shorten \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://example.com"}'
# → 201 { "code": "...", "shortUrl": "http://localhost:3001/...", "originalUrl": "https://example.com" }
```

Visit `http://localhost:3001/<code>` in your browser and you'll be 302'd to the original URL.

**Env vars** (both optional, defaults are sensible for local dev):
- `PORT` — default `3001`
- `BASE_URL` — default `http://localhost:3001` (used to build the `shortUrl` field in responses)

### 2. Frontend — port 5173

```bash
cd output/frontend
npm install
npm run dev
```

Vite serves the SPA at `http://localhost:5173`. The FE calls the BE at `VITE_API_BASE_URL` (default `http://localhost:3001`).

If you want to point the FE at a different backend, set `VITE_API_BASE_URL` before `npm run dev`:

```bash
VITE_API_BASE_URL=http://localhost:4000 npm run dev
```

### Common gotchas

- **CORS** — the BE allows any `localhost` origin in dev. If you change the BE port and the browser still requests `http://localhost:3001`, that's the FE env var, not CORS.
- **Route ordering** — `/api/*` is registered before the catch-all `/:code`. If you add new routes inside `output/backend/src/app.ts`, keep `/api/*` mounts above the redirect router or `/api/links/...` will silently hit the 302 handler.
- **Storage is in-memory** — every BE restart wipes all shortenings. Recents in the FE persist (they live in `localStorage`) but the BE will 404 on them after a restart. This is by design.

---

## What the DevOps stack would deploy

Running `npx cdk deploy` from `output/infra/` (after `npx cdk bootstrap` once per account/region) provisions:

```
                            ┌─────────────────────┐
                            │    CloudFront       │
                            │  (HTTPS, OAC, SPA   │
                            │   error rewrites)   │
                            └──────────┬──────────┘
                                       │
                              ┌────────┴────────┐
                              │                 │
                       (default behavior)       │
                              │                 │
                              ▼                 │
                       ┌─────────────┐          │
                       │   S3 bucket │          │
                       │  (private,  │          │
                       │  OAC only)  │          │
                       │  SPA assets │          │
                       └─────────────┘          │
                                                │
                  ┌─────────────────────────────┘
                  │  (API requests — current setup
                  │   points at API Gateway URL
                  │   directly; see DEPLOYMENT.md
                  │   for adding /api/* behavior
                  │   to CloudFront)
                  ▼
       ┌─────────────────────┐
       │  API Gateway HTTP   │
       │   API (catch-all)   │
       └──────────┬──────────┘
                  │
                  ▼
       ┌─────────────────────┐         ┌──────────────────┐
       │  Lambda             │         │  DynamoDB        │
       │  UrlShortenerApi    │────────▶│  UrlShortenerLinks│
       │  (Express +         │  IAM    │  (on-demand,     │
       │   serverless-http)  │  scoped │   PK=code)       │
       │  nodejs20.x, arm64  │  to ARN │                  │
       └─────────────────────┘         └──────────────────┘
```

### Deploy steps (the human runs these, not the agent)

```bash
# One-time per AWS account + region:
cd output/infra
npx cdk bootstrap aws://<ACCOUNT_ID>/eu-west-1

# Build the backend (CDK uploads dist/ as the Lambda asset):
cd ../backend
npm install
npm run build

# Deploy:
cd ../infra
npm install
npx cdk deploy
```

After the first deploy, copy the `CloudFrontUrl` from stack outputs into the Lambda's `BASE_URL` env var (see [`output/infra/DEPLOYMENT.md`](./infra/DEPLOYMENT.md) for the exact command) and redeploy so the BE returns the right `shortUrl` to clients.

Upload the FE build (`output/frontend/dist/` after `npm run build`) to the S3 bucket from stack outputs, then invalidate the CloudFront cache.

### Known PoC limitation

The BE talks to an **in-memory `Map`**, not DynamoDB. The table is provisioned because the spec asked for a deployable infrastructure shape, but wiring the BE to DynamoDB is explicitly out of scope. Once running in Lambda, each warm container has its own ephemeral store — this is not a durable backend. To make it production-ready, swap `output/backend/src/store.ts` for a DynamoDB-backed implementation using the `TABLE_NAME` env var the stack already injects.

---

## Files at a glance

```
output/
├── PLAN.md                         # Locked contract — source of truth
├── LOG.md                          # Auto-logged tool calls + specialist summaries
├── INTEGRATION.md                  # This file
├── frontend.summary.md             # @frontend's end-of-run note
├── backend.summary.md              # @backend's end-of-run note
├── devops.summary.md               # @devops's end-of-run note
├── frontend/                       # Vite SPA — npm run dev → :5173
├── backend/                        # Express API + Lambda handler — npm run dev → :3001
└── infra/                          # AWS CDK app — npx cdk deploy
```
