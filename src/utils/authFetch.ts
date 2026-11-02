/**
 * Authenticated fetch helper that automatically attaches the
 * Bearer token from localStorage for all API calls.
 */
export async function authFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('boas_auth_token') : null;
  const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
  
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  return window.fetch(input, {
    ...init,
    headers,
  });
}

export default authFetch;
