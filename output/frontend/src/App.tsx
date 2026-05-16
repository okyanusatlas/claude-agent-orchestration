import { useState, useCallback } from 'react';
import { shorten, ApiError } from './api';
import { useRecents, RecentItem } from './useRecents';

// ── Client-side URL validation (mirrors BE rules) ────────────────────────────

function validateUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'URL is required.';

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return 'Enter a valid URL (e.g. https://example.com).';
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'Only http:// and https:// URLs are allowed.';
  }

  return null; // valid
}

// ── Copy helper ───────────────────────────────────────────────────────────────

function useCopyToClipboard() {
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const copy = useCallback(async (text: string, code: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      // Fallback for browsers that block clipboard access
      const el = document.createElement('textarea');
      el.value = text;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    }
  }, []);

  return { copy, copiedCode };
}

// ── Sub-components ────────────────────────────────────────────────────────────

interface RecentRowProps {
  item: RecentItem;
  copiedCode: string | null;
  onCopy: (url: string, code: string) => void;
}

function RecentRow({ item, copiedCode, onCopy }: RecentRowProps) {
  const isCopied = copiedCode === item.code;
  const displayOriginal =
    item.originalUrl.length > 60
      ? item.originalUrl.slice(0, 57) + '...'
      : item.originalUrl;

  return (
    <div style={styles.recentRow}>
      <div style={styles.recentOriginal} title={item.originalUrl}>
        {displayOriginal}
      </div>
      <div style={styles.recentShortRow}>
        <span style={styles.recentShortUrl}>{item.shortUrl}</span>
        <button
          style={isCopied ? styles.copiedButton : styles.copyButton}
          onClick={() => onCopy(item.shortUrl, item.code)}
          aria-label={`Copy short URL for ${item.originalUrl}`}
        >
          {isCopied ? 'Copied!' : 'Copy'}
        </button>
      </div>
      <div style={styles.recentDate}>
        {new Date(item.createdAt).toLocaleString()}
      </div>
    </div>
  );
}

// ── Main App ──────────────────────────────────────────────────────────────────

export default function App() {
  const [inputUrl, setInputUrl] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<RecentItem | null>(null);

  const { recents, addRecent } = useRecents();
  const { copy, copiedCode } = useCopyToClipboard();

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setRequestError(null);
      setLastResult(null);

      const error = validateUrl(inputUrl);
      if (error) {
        setValidationError(error);
        return;
      }
      setValidationError(null);

      setLoading(true);
      try {
        const data = await shorten(inputUrl.trim());
        const item: RecentItem = {
          code: data.code,
          shortUrl: data.shortUrl,
          originalUrl: data.originalUrl,
          createdAt: new Date().toISOString(),
        };
        addRecent(item);
        setLastResult(item);
        setInputUrl('');
      } catch (err) {
        if (err instanceof ApiError) {
          setRequestError(`Error ${err.status}: ${err.message} (${err.slug})`);
        } else {
          setRequestError('Unexpected error — is the backend running on port 3001?');
        }
      } finally {
        setLoading(false);
      }
    },
    [inputUrl, addRecent]
  );

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setInputUrl(e.target.value);
      if (validationError) setValidationError(null);
      if (requestError) setRequestError(null);
    },
    [validationError, requestError]
  );

  return (
    <div style={styles.page}>
      <div style={styles.card}>
        <h1 style={styles.heading}>URL Shortener</h1>
        <p style={styles.sub}>Paste a long URL and get a short one instantly.</p>

        {/* ── Form ── */}
        <form onSubmit={handleSubmit} noValidate style={styles.form}>
          <div style={styles.inputRow}>
            <input
              type="url"
              value={inputUrl}
              onChange={handleInputChange}
              placeholder="https://example.com/some/very/long/path"
              aria-label="URL to shorten"
              aria-describedby={validationError ? 'validation-error' : undefined}
              disabled={loading}
              style={{
                ...styles.input,
                borderColor: validationError ? '#dc2626' : '#d1d5db',
              }}
            />
            <button
              type="submit"
              disabled={loading}
              style={loading ? styles.buttonDisabled : styles.button}
              aria-busy={loading}
            >
              {loading ? 'Shortening…' : 'Shorten'}
            </button>
          </div>

          {validationError && (
            <p id="validation-error" role="alert" style={styles.errorText}>
              {validationError}
            </p>
          )}
          {requestError && (
            <p role="alert" style={styles.errorText}>
              {requestError}
            </p>
          )}
        </form>

        {/* ── Inline success result ── */}
        {lastResult && (
          <div style={styles.successBox} role="status">
            <span style={styles.successLabel}>Short URL created:</span>
            <div style={styles.successShortRow}>
              <a
                href={lastResult.shortUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={styles.successLink}
              >
                {lastResult.shortUrl}
              </a>
              <button
                style={
                  copiedCode === lastResult.code
                    ? styles.copiedButton
                    : styles.copyButton
                }
                onClick={() => copy(lastResult.shortUrl, lastResult.code)}
                aria-label="Copy short URL"
              >
                {copiedCode === lastResult.code ? 'Copied!' : 'Copy'}
              </button>
            </div>
          </div>
        )}

        {/* ── Recents list ── */}
        <section aria-label="Recent links" style={styles.recentsSection}>
          <h2 style={styles.recentsHeading}>Recent links</h2>

          {recents.length === 0 ? (
            <p style={styles.emptyText}>No links yet. Shorten one above.</p>
          ) : (
            <div style={styles.recentsList}>
              {recents.map((item) => (
                <RecentRow
                  key={item.code}
                  item={item}
                  copiedCode={copiedCode}
                  onCopy={copy}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: '100vh',
    backgroundColor: '#f9fafb',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'flex-start',
    padding: '48px 16px',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    boxSizing: 'border-box',
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: '12px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.1), 0 1px 2px rgba(0,0,0,0.06)',
    padding: '40px',
    width: '100%',
    maxWidth: '640px',
  },
  heading: {
    margin: '0 0 4px',
    fontSize: '1.75rem',
    fontWeight: 700,
    color: '#111827',
  },
  sub: {
    margin: '0 0 28px',
    color: '#6b7280',
    fontSize: '0.95rem',
  },
  form: {
    marginBottom: '24px',
  },
  inputRow: {
    display: 'flex',
    gap: '10px',
    alignItems: 'stretch',
  },
  input: {
    flex: 1,
    padding: '10px 14px',
    borderRadius: '8px',
    border: '1.5px solid #d1d5db',
    fontSize: '0.95rem',
    outline: 'none',
    transition: 'border-color 0.15s',
    minWidth: 0,
  },
  button: {
    padding: '10px 20px',
    borderRadius: '8px',
    border: 'none',
    backgroundColor: '#2563eb',
    color: '#ffffff',
    fontWeight: 600,
    fontSize: '0.95rem',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  buttonDisabled: {
    padding: '10px 20px',
    borderRadius: '8px',
    border: 'none',
    backgroundColor: '#93c5fd',
    color: '#ffffff',
    fontWeight: 600,
    fontSize: '0.95rem',
    cursor: 'not-allowed',
    whiteSpace: 'nowrap',
  },
  errorText: {
    margin: '8px 0 0',
    color: '#dc2626',
    fontSize: '0.875rem',
  },
  successBox: {
    backgroundColor: '#f0fdf4',
    border: '1.5px solid #86efac',
    borderRadius: '8px',
    padding: '14px 16px',
    marginBottom: '24px',
  },
  successLabel: {
    display: 'block',
    fontSize: '0.8rem',
    color: '#15803d',
    fontWeight: 600,
    marginBottom: '6px',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  successShortRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  },
  successLink: {
    color: '#1d4ed8',
    fontWeight: 600,
    wordBreak: 'break-all',
    flex: 1,
  },
  recentsSection: {
    marginTop: '8px',
  },
  recentsHeading: {
    margin: '0 0 12px',
    fontSize: '1rem',
    fontWeight: 600,
    color: '#374151',
    borderBottom: '1px solid #e5e7eb',
    paddingBottom: '8px',
  },
  emptyText: {
    color: '#9ca3af',
    fontSize: '0.9rem',
    margin: 0,
  },
  recentsList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  recentRow: {
    backgroundColor: '#f9fafb',
    borderRadius: '8px',
    padding: '12px 14px',
    border: '1px solid #e5e7eb',
  },
  recentOriginal: {
    fontSize: '0.85rem',
    color: '#6b7280',
    marginBottom: '4px',
    wordBreak: 'break-all',
  },
  recentShortRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    marginBottom: '4px',
  },
  recentShortUrl: {
    fontSize: '0.9rem',
    fontWeight: 600,
    color: '#1d4ed8',
    flex: 1,
    wordBreak: 'break-all',
  },
  copyButton: {
    padding: '4px 12px',
    borderRadius: '6px',
    border: '1.5px solid #2563eb',
    backgroundColor: 'transparent',
    color: '#2563eb',
    fontWeight: 600,
    fontSize: '0.8rem',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  copiedButton: {
    padding: '4px 12px',
    borderRadius: '6px',
    border: '1.5px solid #15803d',
    backgroundColor: '#f0fdf4',
    color: '#15803d',
    fontWeight: 600,
    fontSize: '0.8rem',
    cursor: 'default',
    whiteSpace: 'nowrap',
  },
  recentDate: {
    fontSize: '0.75rem',
    color: '#9ca3af',
  },
};
