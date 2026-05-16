# Task: URL Shortener

Build a minimal URL shortener — a self-contained learning project exercising all three of Frontend, Backend, and Infrastructure-as-Code.

## Functionality

- A user pastes a long URL into the UI, clicks **Shorten**, and gets back a short URL.
- Visiting the short URL redirects to the original URL.
- A recent-links list (local to the browser, no auth) shows the user's last 20 shortenings with click-to-copy.

## Constraints

- No auth, no rate limiting (it's a PoC).
- In-memory storage on the backend. The DevOps stack should be designed for DynamoDB, but the BE itself uses an in-memory `Map` — document this clearly in the BE README.
- Short codes are 7 characters from `[a-zA-Z0-9]`.

## Suggested API contract

The Lead Engineer should lock this contract in `output/PLAN.md` before dispatching specialists, refining as needed. Specialists must match it exactly.

| Method | Path                | Request                  | Success Response                                                              | Failure |
|--------|---------------------|--------------------------|-------------------------------------------------------------------------------|---------|
| POST   | `/api/shorten`      | `{ "url": "<string>" }`  | `201 { "code": "<7-char>", "shortUrl": "<string>", "originalUrl": "<string>" }` | `400` invalid URL, `409` code collision after retries |
| GET    | `/api/links/:code`  | —                        | `200 { "code", "originalUrl", "createdAt": "<ISO8601>" }`                     | `404` not found |
| GET    | `/:code`            | —                        | `302` redirect to `originalUrl`                                               | `404` not found |

## Frontend behaviour

- Single page, no routing library needed.
- Form: URL input + Shorten button.
- Recent links list from `localStorage` (key: `urlShortener.recent`), 20 most recent.
- Each list item shows the short URL with a click-to-copy button and the original URL truncated.
- Sensible loading and error states. Validate the URL client-side before submitting.

## Deployment shape (DevOps agent only — do not deploy)

- **Region:** `eu-west-1`
- **API:** Lambda (`nodejs20.x`) behind API Gateway HTTP API
- **Storage:** DynamoDB on-demand, single table, partition key `code` (string)
- **Frontend:** S3 (private) + CloudFront with Origin Access Control
- **Tags:** every resource tagged `Project=multi-agent-swe-poc`
- Document the deploy command (`npx cdk deploy`) in `DEPLOYMENT.md` — the human runs it, not the agent.
