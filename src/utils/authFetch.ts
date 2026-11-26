let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token ? String(token) : null;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function clearAuthToken(): void {
  inMemoryAuthToken = null;
}

/**
 * Authenticated fetch helper that automatically attaches the
 * in-memory Bearer token for all API calls.
 */
export async function authFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const token = inMemoryAuthToken;
  const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  return window.fetch(input, {
    ...init,
    headers,
  });
}

export async function logExportAudit(params: {
  format: 'PDF' | 'CSV' | 'JSON';
  entityType: string;
  details: string;
  recordId?: string;
}): Promise<void> {
  try {
    await authFetch('/api/security/audit-export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch {
    // Non-blocking audit telemetry for file downloads
  }
}

export default authFetch;
