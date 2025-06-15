import { NextRequest } from 'next/server';

export interface CallOpts {
  method?: string;
  body?: unknown;
  token?: string; // session cookie value
  bearer?: string; // Authorization: Bearer
  headers?: Record<string, string>;
  cookies?: Record<string, string>;
}

/** Builds a request for a route handler. Cookies are sent the way a browser would. */
export function req(path: string, opts: CallOpts = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.1', ...(opts.headers ?? {}) };
  const cookies = { ...(opts.cookies ?? {}), ...(opts.token ? { memora_session: opts.token } : {}) };
  const cookie = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
  if (cookie) headers.cookie = cookie;
  if (opts.bearer) headers.authorization = `Bearer ${opts.bearer}`;
  return new NextRequest(`http://localhost${path}`, {
    method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

/** Reads the value of a Set-Cookie the handler returned. */
export function setCookie(res: Response, name: string): string | undefined {
  const raw = res.headers.getSetCookie?.() ?? [];
  const hit = raw.find((c) => c.startsWith(`${name}=`));
  return hit ? hit.split(';')[0].slice(name.length + 1) : undefined;
}
