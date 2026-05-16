# @backend summary

- Started: 2026-05-16
- Files created: 11
- Endpoints implemented: POST /api/shorten, GET /api/links/:code, GET /:code
- Key files: output/backend/src/app.ts, output/backend/src/routes/shorten.ts, output/backend/src/routes/links.ts, output/backend/src/routes/redirect.ts, output/backend/src/store.ts, output/backend/src/code.ts, output/backend/src/lambda.ts, output/backend/src/server.ts
- Notes: No contract gaps found. Route ordering is enforced in app.ts — /api/* registered before /:code. CORS allows any localhost origin (any port), which satisfies the http://localhost:5173 requirement. The in-memory Map store loses all data on process restart; production would back it with DynamoDB (table provisioned by the CDK stack but not wired in this PoC by design). The lambda.ts export uses serverless-http wrapping app.ts; after tsc build, dist/lambda.js exports the named handler symbol as required by the DevOps CDK stack. Rejection sampling is used in code.ts to avoid modulo bias when mapping random bytes to the 62-char alphabet.
