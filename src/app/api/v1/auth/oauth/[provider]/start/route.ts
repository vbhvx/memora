import { NextRequest, NextResponse } from 'next/server';
import { authorizeUrl, isProvider, newState, providerConfigured } from '@/server/services/oauth-service';
import { safeNext } from '@/lib/safe-next';

export async function GET(req: NextRequest, { params }: { params: { provider: string } }) {
  if (!isProvider(params.provider) || !providerConfigured(params.provider)) {
    return NextResponse.redirect(new URL('/login?error=oauth_unavailable', req.url));
  }
  const state = newState();
  const res = NextResponse.redirect(authorizeUrl(params.provider, state));
  const opts = { httpOnly: true, sameSite: 'lax' as const, path: '/', maxAge: 600, secure: process.env.NODE_ENV === 'production' };
  res.cookies.set('memora_oauth_state', state, opts);
  res.cookies.set('memora_oauth_next', safeNext(req.nextUrl.searchParams.get('next')), opts);
  return res;
}
