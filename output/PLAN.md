# URL Shortener — Locked Plan

> **Source of truth for all three specialists.** The contract below is locked. Match it exactly. If you spot a gap, flag it in your summary — don't quietly diverge.

## Goal

A minimal URL shortener PoC exercising FE (React + Vite), BE (Node + Express), and IaC (AWS CDK). User pastes a long URL, clicks **Shorten**, gets a short URL. Visiting the short URL redirects. Recent links list (last 20) lives in `localStorage`.

## Streams

| Stream  | Owner       | Output dir         | What ships                                                        |
|---------|-------------|--------------------|-------------------------------------------------------------------|
| FE      | `@frontend` | `output/frontend/` | Vite SPA, single page, typed API client                           |
| BE      | `@backend`  | `output/backend/`  | Express server + Lambda handler export, in-memory `Map` store     |
| DevOps  | `@devops`   | `output/infra/`    | CDK app: Lambda + HTTP API + DynamoDB + S3 + CloudFront (eu-west-1) |

---

## Locked API Contract

Base URL in local dev: `http://localhost:3001`. The backend constructs `shortUrl` from the `BASE_URL` env var.

### 1. POST `/api/shorten`

Create a short code for a URL.

**Request body (JSON):**
```json
{ "url": "https://example.com/some/long/path" }
```

**Validation:**
- `url` must be a string, parseable by the `URL` constructor.
- Protocol must be `http:` or `https:`. Reject everything else (including `javascript:`, `data:`, `ftp:`).
- Reject empty strings and missing field.

**Success — `201 Created`:**
```json
{
  "code": "aB3xK9z",
  "shortUrl": "http://localhost:3001/aB3xK9z",
  "originalUrl": "https://example.com/some/long/path"
}
```

**Failure responses:**
| Status | Body                                                | When                                          |
|--------|-----------------------------------------------------|-----------------------------------------------|
| 400    | `{ "error": "invalid_url", "message": "<details>" }` | Missing/empty url, unparseable, wrong protocol |
| 409    | `{ "error": "code_collision", "message": "..." }`   | Could not find a free code after 5 retries     |
| 500    | `{ "error": "internal", "message": "..." }`         | Unexpected server error                        |

**Idempotency:** Not required. Submitting the same URL twice MAY return two different codes. (Simpler; documented.)

### 2. GET `/api/links/:code`

Look up a code's metadata.

**Path param:** `code` — 7 chars `[a-zA-Z0-9]`.

**Success — `200 OK`:**
```json
{
  "code": "aB3xK9z",
  "originalUrl": "https://example.com/some/long/path",
  "createdAt": "2026-05-16T12:34:56.789Z"
}
```

**Failure:**
| Status | Body                                            | When                |
|--------|-------------------------------------------------|---------------------|
| 400    | `{ "error": "invalid_code", "message": "..." }` | Code fails regex     |
| 404    | `{ "error": "not_found", "message": "..." }`    | Unknown code         |

### 3. GET `/:code`

Redirect to the original URL.

**Path param:** `code` — 7 chars `[a-zA-Z0-9]`.

**Success — `302 Found`** with `Location: <originalUrl>` header. Body may be empty.

**Failure:**
| Status | Body                                       | When                                    |
|--------|--------------------------------------------|-----------------------------------------|
| 404    | `Not Found` (plain text or JSON, BE choice) | Code unknown, or doesn't match regex     |

**Route ordering note for BE:** `/api/*` must be registered before the catch-all `/:code` route, otherwise `/api/links/...` will match the redirect handler.

---

## Locked shared decisions

| Item                       | Value                                                                 |
|----------------------------|-----------------------------------------------------------------------|
| Short code alphabet        | `[a-zA-Z0-9]` (62 chars)                                              |
| Short code length          | 7 (≈ 3.5 trillion possibilities)                                     |
| Code generation            | Cryptographically random (`crypto.randomBytes` mapped to alphabet)    |
| Collision strategy         | Retry up to 5 times → return 409                                      |
| Storage (BE)               | `Map<string, { originalUrl: string; createdAt: string }>`             |
| Backend port (local)       | `3001`                                                                |
| Frontend dev port (Vite)   | `5173`                                                                |
| BE env var: PORT           | default `3001`                                                        |
| BE env var: BASE_URL       | default `http://localhost:3001` (used to build `shortUrl` field)      |
| FE env var: VITE_API_BASE_URL | default `http://localhost:3001`                                    |
| CORS                       | BE allows any localhost origin (dev only). Specifically must allow `http://localhost:5173`. |
| Date format                | ISO 8601 with milliseconds & Z suffix (`new Date().toISOString()`)    |
| localStorage key           | `urlShortener.recent`                                                 |
| localStorage item shape    | `{ code, shortUrl, originalUrl, createdAt }`                          |
| localStorage cap           | Most recent 20 entries, newest first                                  |

---

## FE deliverables (stream owner: `@frontend`)

- React + TS + Vite SPA in `output/frontend/`.
- `src/api.ts` exports a typed client matching the contract — function signatures:
  - `shorten(url: string): Promise<{ code, shortUrl, originalUrl }>`
  - `getLink(code: string): Promise<{ code, originalUrl, createdAt }>`
  - Both throw a typed error on non-2xx (include the server's `error` slug).
- `src/App.tsx` renders:
  - Form: URL input + Shorten button.
  - Client-side URL validation **mirroring the BE rules** (http/https only).
  - Loading state during request, error message on failure, success row appended to recents.
  - Recents list: 20 most-recent items from `localStorage` (key `urlShortener.recent`), each with click-to-copy on the short URL and truncated original URL.
- Honest empty/loading/error states.
- `README.md` documents: how to run (`npm install && npm run dev`), the `VITE_API_BASE_URL` env var, and that the BE must be running on port 3001.

## BE deliverables (stream owner: `@backend`)

- Node + Express + TS in `output/backend/`.
- `src/server.ts` — boots Express, listens on `PORT`.
- `src/app.ts` — exports the configured Express app (for both server.ts AND lambda.ts to import).
- `src/lambda.ts` — exports `handler` by wrapping the Express app with `serverless-http`. The DevOps stack will reference `dist/lambda.handler`.
- `src/routes/shorten.ts`, `src/routes/links.ts`, `src/routes/redirect.ts` (or similar split).
- `src/store.ts` — `Map`-based store. Functions: `put(code, originalUrl)`, `get(code)`, `has(code)`.
- `src/code.ts` — short code generator (crypto-random, 7 chars from alphabet).
- Input validation (zod or hand-rolled; either is fine).
- Build: `tsc` → `dist/`. `npm run build` must produce `dist/lambda.js` with named export `handler`.
- Scripts: `dev` (tsx watch on src/server.ts), `build` (tsc), `start` (node dist/server.js).
- `README.md` documents endpoints, env vars (`PORT`, `BASE_URL`), the in-memory caveat (production = DynamoDB), and the route-ordering gotcha.
- `CONTRACT.md` reflects each endpoint above.

## DevOps deliverables (stream owner: `@devops`)

- CDK TypeScript app in `output/infra/`.
- Stack name: `UrlShortenerStack`. Region: `eu-west-1`.
- Resources:
  - **DynamoDB table** `UrlShortenerLinks`, on-demand, partition key `code` (S). Stack output: table name.
  - **Lambda function** `UrlShortenerApi`, runtime `nodejs20.x`, architecture `arm64`. Asset points at `../backend/dist`, handler `lambda.handler`. Env vars: `BASE_URL` (set to the CloudFront/API custom domain placeholder — comment that the human fills it in), `TABLE_NAME` (from the DynamoDB table). Grant `dynamodb:GetItem`, `PutItem`, `Query` (scoped to the table ARN).
  - **API Gateway HTTP API** with `$default` route → Lambda integration (so `/api/*` and `/:code` both hit the same Lambda).
  - **S3 bucket** for FE assets — `BlockPublicAccess.BLOCK_ALL`, no public ACLs.
  - **CloudFront distribution** with Origin Access Control to the S3 bucket. Default behavior serves the SPA; if you want to be fancy, an additional behavior routing `/api/*` to the HTTP API origin — otherwise leave the API on its own URL and document it.
  - Tag every resource `Project=multi-agent-swe-poc`.
- `DEPLOYMENT.md`: ASCII architecture diagram, resource descriptions, deploy command (`npx cdk bootstrap` once + `npx cdk deploy`), rough monthly cost at low traffic, IAM the deploying user needs.
- **Important caveat to document:** the BE uses an in-memory `Map`, so once deployed to Lambda the store will be per-warm-container, NOT durable. The DynamoDB table is provisioned but the BE doesn't talk to it yet. Call this out clearly in `DEPLOYMENT.md` — it's a known PoC limitation.

---

## Integration contract — what each side must hold up

The Lead will spot-check these on review:

1. **FE `api.ts`** must call `POST /api/shorten` and `GET /api/links/:code` against `VITE_API_BASE_URL`. No other endpoints invented.
2. **BE** must respond at exactly those paths with exactly those response shapes & status codes. CORS must permit `http://localhost:5173`.
3. **BE** must export `handler` from `dist/lambda.js` after `npm run build`.
4. **DevOps stack** Lambda asset & handler string must reference `../backend/dist` + `lambda.handler`.
5. **Short code regex** `^[a-zA-Z0-9]{7}$` is used identically on both sides for path-param validation.
6. **localStorage** key, cap (20), and item shape are FE-internal — BE has no opinion.

---

## Out of scope (do not build)

- Auth, accounts, rate limiting.
- Click analytics, expiry, custom aliases.
- Production-grade observability / metrics.
- Multi-region, custom domains, WAF.
- Wiring the BE to DynamoDB (stack provisions the table; BE stays in-memory per spec).
