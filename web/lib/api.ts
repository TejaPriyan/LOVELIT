// Talking to the server. Every call goes through request(): it adds the page's CSRF token to anything that
// changes data, turns the server's error body into an ApiError with a message that is safe to show, and
// retries once when the token has gone stale (for example after signing in from another tab).

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field: string | undefined;
  readonly extra: Record<string, unknown>;
  constructor(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.field = typeof extra.field === 'string' ? extra.field : undefined;
    this.extra = extra;
  }
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;

/** The sentence to show a person for any error, caught or not. */
export function messageOf(e: unknown, fallback = 'Something went wrong. Try again in a moment.'): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error && e.name === 'AbortError') return '';
  return fallback;
}

let csrfToken: string | null = null;
let sessionStarter: (() => Promise<void>) | null = null;
let sessionRefresher: (() => Promise<void>) | null = null;

export function setCsrf(token: string | null): void {
  csrfToken = token;
}
export const getCsrf = (): string | null => csrfToken;
/** Called by the session module: how to create a guest session, and how to reload the current one. */
export function registerSessionHooks(start: () => Promise<void>, refresh: () => Promise<void>): void {
  sessionStarter = start;
  sessionRefresher = refresh;
}

export interface RequestOptions {
  json?: unknown;
  /** a raw body, such as a picture */
  body?: Blob | ArrayBuffer;
  contentType?: string;
  signal?: AbortSignal;
  /** do not create a guest session first, even for a change (used by the session calls themselves) */
  noSession?: boolean;
}

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

async function send(method: string, path: string, opts: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  let body: BodyInit | undefined;
  if (opts.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.json);
  } else if (opts.body) {
    headers['Content-Type'] = opts.contentType ?? 'application/octet-stream';
    body = opts.body as BodyInit;
  }
  if (UNSAFE.has(method)) {
    if (!csrfToken && !opts.noSession && sessionStarter) await sessionStarter();
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
  }
  try {
    return await fetch(path, { method, headers, body, credentials: 'same-origin', signal: opts.signal ?? null });
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw e;
    throw new ApiError(0, 'network', 'Could not reach the server. Check your connection and try again.');
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let code = 'error';
  let message = `The server answered with an error (${res.status}). Try again in a moment.`;
  let extra: Record<string, unknown> = {};
  try {
    const data = (await res.json()) as { error?: { code?: string; message?: string; [k: string]: unknown } };
    if (data.error) {
      const { code: c, message: m, ...rest } = data.error;
      if (typeof c === 'string') code = c;
      if (typeof m === 'string' && m) message = m;
      extra = rest;
    }
  } catch {
    // not JSON: keep the generic message
  }
  if (res.status === 429 && !extra.retryAfterMs) extra = { ...extra, retryAfterMs: Number(res.headers.get('retry-after') ?? '0') * 1000 };
  return new ApiError(res.status, code, message, extra);
}

export async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
  let res = await send(method, path, opts);
  if (res.status === 403 && UNSAFE.has(method) && sessionRefresher) {
    const err = await parseError(res.clone());
    if (/out of date/i.test(err.message)) {
      await sessionRefresher();
      res = await send(method, path, opts);
    }
  }
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  const type = res.headers.get('content-type') ?? '';
  if (type.includes('application/json')) return (await res.json()) as T;
  return (await res.text()) as unknown as T;
}

export const api = {
  get: <T>(path: string, opts?: RequestOptions) => request<T>('GET', path, opts),
  post: <T>(path: string, json?: unknown, opts: RequestOptions = {}) => request<T>('POST', path, json === undefined ? opts : { ...opts, json }),
  put: <T>(path: string, json: unknown, opts: RequestOptions = {}) => request<T>('PUT', path, { ...opts, json }),
  patch: <T>(path: string, json: unknown, opts: RequestOptions = {}) => request<T>('PATCH', path, { ...opts, json }),
  del: <T>(path: string, opts?: RequestOptions) => request<T>('DELETE', path, opts),
};

/** Fields that came back with an error, ready to show next to the inputs they belong to. */
export function fieldErrors(e: unknown): Record<string, string> {
  return e instanceof ApiError && e.field ? { [e.field]: e.message } : {};
}
