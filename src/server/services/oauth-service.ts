import { randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { oauthIdentities, users } from '@/db/schema';
import { ApiError } from '../errors/api-error';
import { appUrl } from '../mail';
import { ClientInfo, hashPassword } from '../auth/session';
import { newId } from '../security/crypto';
import { ensureSubscription } from './billing-service';
import { recordActivity } from './events';
import { finishLogin, normalizeEmail } from './identity-service';

export type OAuthProvider = 'google' | 'github';

interface ProviderConfig {
  authUrl: string;
  tokenUrl: string;
  scope: string;
  idEnv: string;
  secretEnv: string;
}

const PROVIDERS: Record<OAuthProvider, ProviderConfig> = {
  google: {
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'openid email profile',
    idEnv: 'GOOGLE_CLIENT_ID',
    secretEnv: 'GOOGLE_CLIENT_SECRET',
  },
  github: {
    authUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    scope: 'read:user user:email',
    idEnv: 'GITHUB_CLIENT_ID',
    secretEnv: 'GITHUB_CLIENT_SECRET',
  },
};

export const isProvider = (v: string): v is OAuthProvider => v in PROVIDERS;
export const providerConfigured = (p: OAuthProvider) =>
  !!(process.env[PROVIDERS[p].idEnv] && process.env[PROVIDERS[p].secretEnv]);
export const enabledProviders = (): OAuthProvider[] =>
  (Object.keys(PROVIDERS) as OAuthProvider[]).filter(providerConfigured);

const redirectUri = (p: OAuthProvider) => `${appUrl()}/api/v1/auth/oauth/${p}/callback`;

export function authorizeUrl(p: OAuthProvider, state: string): string {
  const cfg = PROVIDERS[p];
  const q = new URLSearchParams({
    client_id: process.env[cfg.idEnv]!,
    redirect_uri: redirectUri(p),
    response_type: 'code',
    scope: cfg.scope,
    state,
  });
  return `${cfg.authUrl}?${q}`;
}

export const newState = () => randomBytes(24).toString('base64url');

async function fetchProfile(p: OAuthProvider, code: string): Promise<{ id: string; email: string; name: string }> {
  const cfg = PROVIDERS[p];
  const tokenRes = await fetch(cfg.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      client_id: process.env[cfg.idEnv]!,
      client_secret: process.env[cfg.secretEnv]!,
      code,
      redirect_uri: redirectUri(p),
      grant_type: 'authorization_code',
    }),
  });
  const access = (await tokenRes.json().catch(() => ({})))?.access_token as string | undefined;
  if (!tokenRes.ok || !access) throw ApiError.of('OAUTH_FAILED', 'Could not complete sign-in with that provider.', 400);
  const auth = { Authorization: `Bearer ${access}`, Accept: 'application/json', 'User-Agent': 'Memora' };

  if (p === 'google') {
    const u = await (await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: auth })).json();
    if (!u.sub || !u.email || u.email_verified === false) throw ApiError.of('OAUTH_FAILED', 'Your Google email is not verified.', 400);
    return { id: String(u.sub), email: u.email, name: u.name || u.email.split('@')[0] };
  }
  const u = await (await fetch('https://api.github.com/user', { headers: auth })).json();
  const emails: Array<{ email: string; primary: boolean; verified: boolean }> = await (
    await fetch('https://api.github.com/user/emails', { headers: auth })
  ).json();
  const primary = Array.isArray(emails) ? emails.find((e) => e.primary && e.verified) : undefined;
  if (!u.id || !primary) throw ApiError.of('OAUTH_FAILED', 'Your GitHub account has no verified primary email.', 400);
  return { id: String(u.id), email: primary.email, name: u.name || u.login || primary.email.split('@')[0] };
}

/** Finds the linked or same-email account, or creates a verified one. Two-factor still applies if it is on. */
export async function loginWithOAuth(p: OAuthProvider, code: string, info: ClientInfo) {
  const profile = await fetchProfile(p, code);
  const email = normalizeEmail(profile.email);
  const [identity] = await db
    .select()
    .from(oauthIdentities)
    .where(and(eq(oauthIdentities.provider, p), eq(oauthIdentities.providerId, profile.id)));
  const [byEmail] = identity
    ? await db.select().from(users).where(eq(users.id, identity.userId))
    : await db.select().from(users).where(eq(users.email, email));
  let user = byEmail;
  if (!user) {
    [user] = await db
      .insert(users)
      .values({
        id: newId('usr'),
        email,
        name: profile.name,
        passwordHash: await hashPassword(randomBytes(32).toString('hex')),
        passwordSet: false,
        emailVerifiedAt: new Date(),
      })
      .returning();
    await ensureSubscription(user.id);
    await recordActivity(user.id, 'account.created', `Signed up with ${p}`, info.ip);
  } else if (!user.emailVerifiedAt) {
    [user] = await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, user.id)).returning();
  }
  if (!identity) {
    await db.insert(oauthIdentities).values({ id: newId('oid'), userId: user.id, provider: p, providerId: profile.id, email });
  }
  if (user.status === 'deactivated') {
    throw ApiError.of('ACCOUNT_DEACTIVATED', 'This account is deactivated. Log in with your password to reactivate it.', 403);
  }
  if (user.totpEnabledAt || user.emailOtpEnabled) return { kind: 'mfa' as const, userId: user.id };
  const result = await finishLogin(user, info);
  if (result.status !== 'ok') throw ApiError.of('OAUTH_FAILED', 'Could not sign in.', 400);
  return { kind: 'session' as const, token: result.token };
}
