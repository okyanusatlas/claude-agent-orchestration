# URL Shortener — Frontend

React + TypeScript + Vite SPA.

## Running locally

```bash
npm install
npm run dev
```

The app runs at **http://localhost:5173** by default.

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:3001` | Base URL of the backend API |

Create a `.env.local` file in this directory to override:

```
VITE_API_BASE_URL=http://localhost:3001
```

## Backend requirement

The backend **must be running on port 3001** (or whatever `VITE_API_BASE_URL` points to) before using the app. Without it, all shorten requests will fail with a network error.

See `output/backend/README.md` for backend setup instructions.

## Building for production

```bash
npm run build
```

Output goes to `dist/`. Serve it via any static host or the DevOps CDK stack (`output/infra/`).

## Features

- Paste a URL, click **Shorten**, get a short URL instantly.
- Client-side validation mirrors backend rules: only `http://` and `https://` URLs accepted.
- Honest loading, error, and empty states.
- Last 20 shortened links stored in `localStorage` (key: `urlShortener.recent`), newest first.
- Click-to-copy on any short URL in the recents list.
- Recents persist across page refreshes.

## Contract notes

- The backend returns `shortUrl` already fully constructed — the frontend does not build it.
- The `localStorage` item shape is `{ code, shortUrl, originalUrl, createdAt }`.
- Short code format expected from backend: `^[a-zA-Z0-9]{7}$`.
- `getLink` (GET `/api/links/:code`) is exported from `src/api.ts` per the contract but is not used in the UI (the UI only calls `shorten`). It is available for future use or testing.
