import { NextRequest, NextResponse } from 'next/server';
import { clientInfo, createMfaToken, mfaCookie, sessionCookie } from '@/server/auth/session';
import { isProvider, loginWithOAuth, providerConfigured } from '@/server/services/oauth-service';
import { safeEqual } from '@/server/security/crypto';
import { safeNext } from '@/lib/safe-next';

// Not exercised by the automated tests: it needs real provider credentials.
export async function GET(req: NextRequest, { params }: { params: { provider: string } }) {
  const fail = (code: string) => NextResponse.redirect(new URL(`/login?error=${code}`, req.url));
  if (!isProvider(params.provider) || !providerConfigured(params.provider)) return fail('oauth_unavailable');
  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const saved = req.cookies.get('memora_oauth_state')?.value;
  if (!code || !state || !saved || !safeEqual(state, saved)) return fail('oauth_state');
  const next = safeNext(req.cookies.get('memora_oauth_next')?.value);
  try {
    const result = await loginWithOAuth(params.provider, code, clientInfo(req));
    const res = NextResponse.redirect(
      new URL(result.kind === 'mfa' ? `/verify-otp?next=${encodeURIComponent(next)}` : next, req.url)
    );
    if (result.kind === 'mfa') res.cookies.set(mfaCookie(await createMfaToken(result.userId)));
    else res.cookies.set(sessionCookie(result.token));
    res.cookies.delete('memora_oauth_state');
    res.cookies.delete('memora_oauth_next');
    return res;
  } catch (err: any) {
    return fail(err?.code === 'ACCOUNT_DEACTIVATED' ? 'deactivated' : 'oauth_failed');
  }
}
