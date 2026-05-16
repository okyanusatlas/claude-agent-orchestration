/**
 * In-memory store backed by a plain Map.
 *
 * Production note: this store is intentionally ephemeral — every process
 * restart loses all data. In production the store would be backed by
 * DynamoDB (table: UrlShortenerLinks, partition key: code). The CDK stack
 * in output/infra/ provisions that table. Wiring the BE to DynamoDB is
 * explicitly out of scope for this PoC.
 */

export interface LinkRecord {
  originalUrl: string;
  createdAt: string; // ISO 8601 with milliseconds, e.g. "2026-05-16T12:34:56.789Z"
}

const store = new Map<string, LinkRecord>();

export function put(code: string, originalUrl: string): LinkRecord {
  const record: LinkRecord = {
    originalUrl,
    createdAt: new Date().toISOString(),
  };
  store.set(code, record);
  return record;
}

export function get(code: string): LinkRecord | undefined {
  return store.get(code);
}

export function has(code: string): boolean {
  return store.has(code);
}
