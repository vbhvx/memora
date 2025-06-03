import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { NextRequest } from 'next/server';

import { eq } from 'drizzle-orm';
import { signingSecretString } from './secret';
import { db } from '@/db/client';
import { apiKeys, userSessions, users } from '@/db/schema';
import { hashToken, newId } from '../security/crypto';

const getSigningSecret = (): Uint8Array => new TextEncoder().encode(signingSecretString());

export const SESSION_COOKIE_NAME = 'memora_session';
export const SESSION_EXPIRY = '7d';

export const SESSION_SECONDS = 60 * 60 * 24 * 7;
export const MFA_COOKIE_NAME = 'memora_mfa';
const MFA_WINDOW_SECONDS = 60 * 10;
export const API_KEY_PREFIX = 'mk_';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  /** Server-side session row id (absent for API keys and Clerk sessions). */
  sid?: string;
  via?: 'cookie' | 'apikey' | 'clerk';
}

export async function hashPassword(password: string): Promise<string> {
  const salt = await bcrypt.genSalt(12);
  return bcrypt.hash(password, salt);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signSessionToken(user: AuthUser): Promise<string> {
  return new SignJWT({
    id: user.id,
    email: user.email,
    name: user.name,
    ...(user.sid ? { sid: user.sid } : {}),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(SESSION_EXPIRY)
    .sign(getSigningSecret());
}

export async function verifySessionToken(token: string): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSigningSecret());
    if (!payload.id || !payload.email || !payload.name || payload.purpose) {
      return null;
    }
    return {
      id: payload.id as string,
      email: payload.email as string,
      name: payload.name as string,
      ...(payload.sid ? { sid: payload.sid as string } : {}),
    };
  } catch {
    return null;
  }
}

export interface ClientInfo {
  userAgent?: string | null;
  ip?: string | null;
}

export function clientInfo(req: Request): ClientInfo {
  return {
    userAgent: req.headers.get('user-agent')?.slice(0, 300) ?? null,
    ip: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || null,
  };
}

/** Creates the server-side session row and the signed token that points at it. */
export async function createSession(
  user: { id: string; email: string; name: string },
  info: ClientInfo = {}
): Promise<string> {
  const sid = newId('ses');
  await db.insert(userSessions).values({
    id: sid,
    userId: user.id,
    userAgent: info.userAgent ?? null,
    ip: info.ip ?? null,
    expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
  });
  return signSessionToken({ id: user.id, email: user.email, name: user.name, sid });
}

export function sessionCookie(token: string) {
  return {
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: SESSION_SECONDS,
  };
}

export const clearedSessionCookie = () => ({ ...sessionCookie(''), maxAge: 0 });

/**
 * A signed token is only good while its session row is live and the account is active, so sessions can be
 * listed and revoked and deactivation takes effect at once. Tokens with no session id (issued before the
 * account flow) are refused outside the test environment; their owners log in once.
 */
export async function authenticateToken(token: string): Promise<AuthUser | null> {
  const user = await verifySessionToken(token);
  if (!user) return null;
  if (!user.sid) return process.env.NODE_ENV === 'test' ? { ...user, via: 'cookie' } : null;
  const [row] = await db
    .select({
      userId: userSessions.userId,
      revokedAt: userSessions.revokedAt,
      expiresAt: userSessions.expiresAt,
      lastSeenAt: userSessions.lastSeenAt,
      status: users.status,
    })
    .from(userSessions)
    .innerJoin(users, eq(users.id, userSessions.userId))
    .where(eq(userSessions.id, user.sid))
    .limit(1);
  if (!row || row.userId !== user.id || row.revokedAt || row.expiresAt < new Date() || row.status !== 'active') {
    return null;
  }
  if (Date.now() - row.lastSeenAt.getTime() > 5 * 60_000) {
    await db.update(userSessions).set({ lastSeenAt: new Date() }).where(eq(userSessions.id, user.sid)).catch(() => undefined);
  }
  return { ...user, via: 'cookie' };
}

/** API keys act as their owner on data endpoints. They stop when revoked, or the account is inactive or unverified. */
async function authenticateApiKey(raw: string): Promise<AuthUser | null> {
  const [row] = await db
    .select({ key: apiKeys, user: users })
    .from(apiKeys)
    .innerJoin(users, eq(users.id, apiKeys.userId))
    .where(eq(apiKeys.keyHash, hashToken(raw)))
    .limit(1);
  if (!row || row.key.revokedAt || row.user.status !== 'active' || !row.user.emailVerifiedAt) return null;
  if (!row.key.lastUsedAt || Date.now() - row.key.lastUsedAt.getTime() > 60_000) {
    await db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, row.key.id)).catch(() => undefined);
  }
  return { id: row.user.id, email: row.user.email, name: row.user.name, via: 'apikey' };
}

export async function getSessionUser(
  req: NextRequest,
  opts: { allowApiKey?: boolean } = {}
): Promise<AuthUser | null> {
  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    if (token.startsWith(API_KEY_PREFIX)) {
      return opts.allowApiKey === false ? null : authenticateApiKey(token);
    }
    const user = await authenticateToken(token);
    if (user) return user;
  }

  const cookie = req.cookies.get(SESSION_COOKIE_NAME);
  if (cookie && cookie.value) {
    const user = await authenticateToken(cookie.value);
    if (user) return user;
  }

  return null;
}

/** Short-lived token proving the password step passed while two-factor is still pending. */
export async function createMfaToken(userId: string): Promise<string> {
  return new SignJWT({ userId, purpose: 'mfa' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${MFA_WINDOW_SECONDS}s`)
    .sign(getSigningSecret());
}

export async function readMfaToken(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSigningSecret());
    return payload.purpose === 'mfa' && typeof payload.userId === 'string' ? payload.userId : null;
  } catch {
    return null;
  }
}

export const mfaCookie = (value: string) => ({
  name: MFA_COOKIE_NAME,
  value,
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/api/v1/auth',
  maxAge: value ? MFA_WINDOW_SECONDS : 0,
});
