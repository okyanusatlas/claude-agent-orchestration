# URL Shortener — Backend

Node + Express + TypeScript API for the URL Shortener PoC.

---

## Quick start

```bash
npm install
npm run dev        # tsx watch — hot-reloads on file change
```

The server starts on **http://localhost:3001** by default.

---

## Environment variables

| Variable   | Default                  | Description                                                      |
|------------|--------------------------|------------------------------------------------------------------|
| `PORT`     | `3001`                   | Port the Express server listens on.                              |
| `BASE_URL` | `http://localhost:3001`  | Base URL prepended to the short code when building `shortUrl`.   |

Example `.env` for local dev:

```
PORT=3001
BASE_URL=http://localhost:3001
```

---

## Scripts

| Command         | What it does                                      |
|-----------------|---------------------------------------------------|
| `npm run dev`   | Start with `tsx watch` — auto-restarts on change. |
| `npm run build` | Compile TypeScript → `dist/` via `tsc`.           |
| `npm start`     | Run the compiled server (`node dist/server.js`).  |

---

## Endpoints

| Method | Path               | Description                              | Success         |
|--------|--------------------|------------------------------------------|-----------------|
| POST   | `/api/shorten`     | Shorten a URL, returns code + shortUrl   | 201             |
| GET    | `/api/links/:code` | Fetch metadata for a short code          | 200             |
| GET    | `/:code`           | Redirect to the original URL             | 302             |

Full request/response shapes are in [CONTRACT.md](./CONTRACT.md).

---

## Route ordering

`/api/*` routes are registered **before** the catch-all `/:code` redirect handler. If the order were reversed, `GET /api/links/aB3xK9z` would match the redirect handler and issue a 404 instead of returning the link metadata.

---

## In-memory store

`src/store.ts` uses a plain `Map<string, { originalUrl, createdAt }>`. All data is lost when the process restarts.

**Production:** This store would be backed by a DynamoDB table (`UrlShortenerLinks`, partition key `code`). The CDK stack in `output/infra/` provisions that table. Wiring the Lambda to DynamoDB is explicitly out of scope for this PoC — see `output/infra/DEPLOYMENT.md` for the known limitation note.

---

## Lambda export

`src/lambda.ts` wraps the Express app with `serverless-http` and exports `handler`. After `npm run build`:

```
dist/
  lambda.js      ← exports { handler }
  server.js
  app.js
  ...
```

The DevOps CDK stack references `../backend/dist` as the Lambda asset and `lambda.handler` as the handler string.

---

## CORS

The server allows any `localhost` origin (any port) via the `cors` middleware. This is dev-only behaviour. In production behind CloudFront, CORS headers would be set at the CDK / CloudFront layer.
