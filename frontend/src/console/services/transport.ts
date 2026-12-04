export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '');
export const apiDocsUrl = /^https?:/.test(API_BASE) ? new URL('/docs', API_BASE).href : '/api-docs';

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function request(endpoint: string, options: RequestInit = {}) {
  const read = !options.method || options.method === 'GET';
  const timeout = AbortSignal.timeout(read ? 60000 : 330000);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  const headers = new Headers(options.headers);
  if (options.body) headers.set('Content-Type', 'application/json');
  headers.set('Accept', 'application/json, text/plain');
  const url = API_BASE + endpoint;
  for (let attempt = 0; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, { ...options, headers, signal, credentials: 'include', cache: 'no-store' });
    } catch (cause) {
      if (options.signal?.aborted) throw cause;
      if (timeout.aborted) throw new ApiError('The backend took too long to respond. Check its status before retrying.', 408);
      if (read && attempt === 0) continue;
      throw new ApiError('Cannot reach the RepoMind API. Check the backend connection.', 0);
    }
    if (response.ok) return response;
    if (read && !attempt && [502, 503, 504].includes(response.status)) continue;
    if (response.status === 401 && !endpoint.startsWith('/auth/')) window.dispatchEvent(new Event('rm-auth-required'));
    const body = await response.json().catch(() => null);
    const detail = body?.detail;
    const message = typeof detail === 'string' ? detail : Array.isArray(detail) ? detail[0]?.msg : detail?.message || body?.message;
    throw new ApiError(response.status >= 500 ? 'The backend could not complete this request. Check service health and retry.' :
      message || `Request failed (HTTP ${response.status}).`, response.status);
  }
}

export async function fetchJson<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const res = await request(endpoint, options);
  return res.status === 204 ? undefined as T : res.json();
}
