# API Contract

This file confirms every endpoint from `output/PLAN.md` is implemented. Shapes are reproduced verbatim from the locked contract.

---

## POST `/api/shorten`

**Handler:** `src/routes/shorten.ts`

**Request body (JSON):**
```json
{ "url": "https://example.com/some/long/path" }
```

**Validation rules:**
- `url` must be present and non-empty.
- Must be parseable by `new URL()`.
- Protocol must be `http:` or `https:`. `javascript:`, `data:`, `ftp:`, etc. are rejected.

**Responses:**

| Status | Body shape                                                        | When                                          |
|--------|-------------------------------------------------------------------|-----------------------------------------------|
| 201    | `{ "code": "aB3xK9z", "shortUrl": "...", "originalUrl": "..." }` | Success                                       |
| 400    | `{ "error": "invalid_url", "message": "<details>" }`             | Missing/empty url, unparseable, wrong protocol |
| 409    | `{ "error": "code_collision", "message": "..." }`                | No free code after 5 retries                  |
| 500    | `{ "error": "internal", "message": "..." }`                      | Unexpected server error                        |

**`shortUrl`** is built as `${BASE_URL}/${code}` where `BASE_URL` defaults to `http://localhost:3001`.

**Idempotency:** Not required. Two requests for the same URL may return two different codes.

---

## GET `/api/links/:code`

**Handler:** `src/routes/links.ts`

**Path param:** `code` — validated against `^[a-zA-Z0-9]{7}$`.

**Responses:**

| Status | Body shape                                                                        | When                   |
|--------|-----------------------------------------------------------------------------------|------------------------|
| 200    | `{ "code": "aB3xK9z", "originalUrl": "...", "createdAt": "2026-05-16T12:34:56.789Z" }` | Found               |
| 400    | `{ "error": "invalid_code", "message": "..." }`                                   | Code fails regex       |
| 404    | `{ "error": "not_found", "message": "..." }`                                      | Unknown code           |

**`createdAt`** is ISO 8601 with milliseconds and Z suffix (`new Date().toISOString()`).

---

## GET `/:code`

**Handler:** `src/routes/redirect.ts`

**Path param:** `code` — validated against `^[a-zA-Z0-9]{7}$`.

**Responses:**

| Status | Body / Headers                           | When                              |
|--------|------------------------------------------|-----------------------------------|
| 302    | `Location: <originalUrl>` header set     | Code exists                       |
| 404    | `Not Found` (plain text)                 | Unknown code or invalid code format |

---

## Contract gaps / notes

No gaps identified. All three endpoints from `output/PLAN.md` are implemented exactly:
- Status codes match.
- Response body shapes match field-for-field.
- `^[a-zA-Z0-9]{7}$` regex is used identically on both `/api/links/:code` and `/:code`.
- Route registration order is correct (`/api/*` before `/:code`).
- `BASE_URL` env var drives `shortUrl` construction.
- CORS allows `http://localhost:5173` (any localhost port, any port).
