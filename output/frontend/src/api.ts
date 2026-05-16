const API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3001';

// ── Typed error ──────────────────────────────────────────────────────────────

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly slug: string,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ErrorBody {
  error: string;
  message: string;
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (res.ok) {
    return (await res.json()) as T;
  }

  let slug = 'unknown';
  let message = `HTTP ${res.status}`;

  try {
    const body = (await res.json()) as ErrorBody;
    slug = body.error ?? slug;
    message = body.message ?? message;
  } catch {
    // ignore parse errors — keep defaults
  }

  throw new ApiError(res.status, slug, message);
}

// ── Response shapes (matching locked contract) ────────────────────────────────

export interface ShortenResponse {
  code: string;
  shortUrl: string;
  originalUrl: string;
}

export interface LinkResponse {
  code: string;
  originalUrl: string;
  createdAt: string;
}

// ── API functions ─────────────────────────────────────────────────────────────

/**
 * POST /api/shorten
 * Returns the server-built shortUrl — do NOT construct it on the FE.
 */
export async function shorten(url: string): Promise<ShortenResponse> {
  const res = await fetch(`${API_BASE}/api/shorten`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });

  return handleResponse<ShortenResponse>(res);
}

/**
 * GET /api/links/:code
 * code must be 7 chars [a-zA-Z0-9] — validated before calling.
 */
export async function getLink(code: string): Promise<LinkResponse> {
  const res = await fetch(`${API_BASE}/api/links/${encodeURIComponent(code)}`);
  return handleResponse<LinkResponse>(res);
}
