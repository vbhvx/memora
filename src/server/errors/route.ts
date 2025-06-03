import { NextRequest, NextResponse } from 'next/server';
import { formatErrorResponse } from './api-error';
import { requireAuth } from '../auth/guard';
import { AuthUser, clientInfo, ClientInfo } from '../auth/session';

interface Ctx<P> {
  req: NextRequest;
  user: AuthUser;
  info: ClientInfo;
  params: P;
  body: any;
}

/**
 * Authenticated JSON route. Account and security routes refuse API keys (`allowApiKey: false`);
 * data routes keep accepting them.
 */
export function authed<P = Record<string, string>>(
  fn: (c: Ctx<P>) => Promise<NextResponse | Record<string, unknown>>,
  opts: { allowApiKey?: boolean; body?: boolean } = {}
) {
  return async (req: NextRequest, extra: { params: P }) => {
    try {
      const user = await requireAuth(req, { allowApiKey: opts.allowApiKey ?? false });
      let body: any = undefined;
      if (opts.body !== false && req.method !== 'GET' && req.method !== 'DELETE') {
        body = await req.json().catch(() => ({}));
      } else if (req.method === 'DELETE') {
        body = await req.json().catch(() => ({}));
      }
      const out = await fn({ req, user, info: clientInfo(req), params: extra?.params as P, body });
      return out instanceof NextResponse ? out : NextResponse.json(out);
    } catch (err) {
      return formatErrorResponse(err);
    }
  };
}

/** Public JSON route (login, signup, recovery). */
export function open<P = Record<string, string>>(
  fn: (c: { req: NextRequest; info: ClientInfo; params: P; body: any }) => Promise<NextResponse | Record<string, unknown>>
) {
  return async (req: NextRequest, extra: { params: P }) => {
    try {
      const body = req.method === 'GET' ? undefined : await req.json().catch(() => ({}));
      const out = await fn({ req, info: clientInfo(req), params: extra?.params as P, body });
      return out instanceof NextResponse ? out : NextResponse.json(out);
    } catch (err) {
      return formatErrorResponse(err);
    }
  };
}
