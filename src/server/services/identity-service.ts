import { and, desc, eq, isNull, ne } from 'drizzle-orm';
import { db } from '@/db/client';
import { userSessions, users } from '@/db/schema';
import { ApiError } from '../errors/api-error';
import { ClientInfo, createSession, hashPassword, comparePassword } from '../auth/session';
import { passwordProblem } from '../auth/password-policy';
import { PlanKey, isPlanKey } from '@/lib/plans';
import { rateLimit } from '../security/rate-limit';
import { newId } from '../security/crypto';
import { resetPasswordMail, sendMail, verifyEmailMail } from '../mail';
import { changePlan, ensureSubscription } from './billing-service';
import { notify, recordActivity } from './events';
import { consumeToken, issueToken } from './token-service';

type UserRow = typeof users.$inferSelect;

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Compared against when the email is unknown so a miss costs the same time as a wrong password. */
const DUMMY_HASH = '$2a$12$CwTycUXWue0Thq9StjUM0uJ8nT3YrWwF3q3oYvX0m9dQpZ0kq6Q1u';

export const publicUser = (u: UserRow) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  createdAt: u.createdAt,
  onboardedAt: u.onboardedAt,
  emailVerifiedAt: u.emailVerifiedAt,
});

export async function sendVerificationEmail(user: Pick<UserRow, 'id' | 'email'>) {
  const token = await issueToken(user.id, 'email_verify');
  await sendMail(verifyEmailMail(user.email, token));
}

export interface SignUpInput {
  name?: string;
  email: string;
  password: string;
  plan?: string;
}

export async function signUp(input: SignUpInput, info: ClientInfo) {
  rateLimit('signup-ip', info.ip || 'unknown', 20, 600);
  const email = normalizeEmail(input.email);
  const problem = passwordProblem(input.password, email);
  if (problem) throw ApiError.of('WEAK_PASSWORD', problem, 422, [{ field: 'password', code: 'WEAK_PASSWORD', message: problem }]);
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (existing) {
    throw ApiError.badRequest('An account with this email already exists.', [
      { field: 'email', code: 'EMAIL_ALREADY_EXISTS', message: 'Email already registered' },
    ]);
  }

  const [user] = await db
    .insert(users)
    .values({
      id: newId('usr'),
      email,
      name: input.name?.trim() || email.split('@')[0],
      passwordHash: await hashPassword(input.password),
    })
    .returning()
    .catch((err: any) => {
      if (err?.code === '23505') {
        throw ApiError.badRequest('An account with this email already exists.', [
          { field: 'email', code: 'EMAIL_ALREADY_EXISTS', message: 'Email already registered' },
        ]);
      }
      throw err;
    });

  await ensureSubscription(user.id);
  const plan: PlanKey = isPlanKey(input.plan) ? input.plan : 'free';
  if (plan !== 'free') await changePlan(user.id, plan, { simulatedCardIfMissing: true });

  await sendVerificationEmail(user);
  await notify(user.id, 'Welcome to Memora', 'Finish setup, then write your first note and try an AI action.', '/');
  await recordActivity(user.id, 'account.created', plan !== 'free' ? `Started on the ${plan} plan` : undefined, info.ip);
  const token = await createSession(user, info);
  return { user: publicUser(user), token };
}

export type LoginResult =
  | { status: 'ok'; user: ReturnType<typeof publicUser>; token: string }
  | { status: 'mfa'; userId: string; methods: Array<'totp' | 'email' | 'recovery'> }
  | { status: 'deactivated' };

export async function verifyCredentials(email: string, password: string): Promise<UserRow> {
  const [user] = await db.select().from(users).where(eq(users.email, normalizeEmail(email)));
  const ok = await comparePassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw ApiError.of('INVALID_CREDENTIALS', 'Invalid email or password.', 401);
  return user;
}

export async function login(
  input: { email: string; password: string; reactivate?: boolean },
  info: ClientInfo
): Promise<LoginResult> {
  const email = normalizeEmail(input.email);
  rateLimit('login-ip', info.ip || 'unknown', 30, 600);
  rateLimit('login-email', email, 10, 600);
  let user = await verifyCredentials(email, input.password);

  if (user.status === 'deactivated') {
    // Only reached with the right password, so this reveals nothing to a guesser.
    if (!input.reactivate) return { status: 'deactivated' };
    [user] = await db
      .update(users)
      .set({ status: 'active', deactivatedAt: null, updatedAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();
    await recordActivity(user.id, 'account.reactivated', undefined, info.ip);
  }

  if (user.totpEnabledAt || user.emailOtpEnabled) {
    const methods: Array<'totp' | 'email' | 'recovery'> = [];
    if (user.totpEnabledAt) methods.push('totp');
    if (user.emailOtpEnabled && user.emailVerifiedAt) methods.push('email');
    methods.push('recovery');
    return { status: 'mfa', userId: user.id, methods };
  }
  return finishLogin(user, info);
}

export async function finishLogin(user: UserRow, info: ClientInfo): Promise<LoginResult> {
  const token = await createSession(user, info);
  await recordActivity(user.id, 'auth.login', info.userAgent?.slice(0, 80), info.ip);
  return { status: 'ok', user: publicUser(user), token };
}

export async function logoutSession(sid: string | undefined) {
  if (sid) {
    await db.update(userSessions).set({ revokedAt: new Date() }).where(and(eq(userSessions.id, sid), isNull(userSessions.revokedAt)));
  }
}

export async function revokeAllSessions(userId: string, exceptSid?: string) {
  await db
    .update(userSessions)
    .set({ revokedAt: new Date() })
    .where(
      and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt), exceptSid ? ne(userSessions.id, exceptSid) : undefined)
    );
}

export async function listSessions(userId: string, currentSid?: string) {
  const rows = await db
    .select()
    .from(userSessions)
    .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)))
    .orderBy(desc(userSessions.lastSeenAt));
  return rows
    .filter((r) => r.expiresAt > new Date())
    .map((r) => ({
      id: r.id,
      userAgent: r.userAgent,
      ip: r.ip,
      createdAt: r.createdAt.toISOString(),
      lastSeenAt: r.lastSeenAt.toISOString(),
      current: r.id === currentSid,
    }));
}

export async function revokeSession(userId: string, sessionId: string) {
  const rows = await db
    .update(userSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(userSessions.id, sessionId), eq(userSessions.userId, userId), isNull(userSessions.revokedAt)))
    .returning({ id: userSessions.id });
  if (rows.length !== 1) throw ApiError.notFound('Session not found.');
  await recordActivity(userId, 'session.revoked');
}

/* ---- email verification ---- */

export async function verifyEmail(rawToken: string) {
  const userId = await consumeToken(rawToken, 'email_verify');
  if (!userId) throw ApiError.of('INVALID_TOKEN', 'This link is invalid or has expired. Request a new one from your account.', 400);
  const [user] = await db.update(users).set({ emailVerifiedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, userId)).returning();
  await recordActivity(userId, 'email.verified');
  await notify(userId, 'Email verified', 'You can now create API keys and turn on emailed codes.', '/security');
  return user;
}

export async function resendVerification(userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw ApiError.notFound('User not found.');
  if (user.emailVerifiedAt) return;
  rateLimit('resend-verify', userId, 3, 600);
  await sendVerificationEmail(user);
}

export async function requireVerifiedEmail(userId: string, action: string) {
  const [user] = await db.select({ v: users.emailVerifiedAt }).from(users).where(eq(users.id, userId));
  if (!user?.v) throw ApiError.of('EMAIL_NOT_VERIFIED', `Verify your email address to ${action}.`, 403);
}

/* ---- password recovery and change ---- */

/** Always resolves quietly so the response never reveals whether the address has an account. */
export async function requestPasswordReset(emailInput: string, info: ClientInfo) {
  const email = normalizeEmail(emailInput);
  rateLimit('forgot-ip', info.ip || 'unknown', 10, 600);
  rateLimit('forgot-email', email, 3, 600);
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user || !user.passwordSet) return;
  const token = await issueToken(user.id, 'password_reset');
  await sendMail(resetPasswordMail(user.email, token));
}

export async function resetPassword(rawToken: string, newPassword: string, info: ClientInfo) {
  rateLimit('reset-ip', info.ip || 'unknown', 20, 600);
  // Check the password first so a rejected password does not burn the single-use link.
  const early = passwordProblem(newPassword);
  if (early) throw ApiError.of('WEAK_PASSWORD', early, 422);
  const userId = await consumeToken(rawToken, 'password_reset');
  if (!userId) throw ApiError.of('INVALID_TOKEN', 'This reset link is invalid or has expired.', 400);
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  const problem = passwordProblem(newPassword, user.email);
  if (problem) throw ApiError.of('WEAK_PASSWORD', problem, 422);
  await db.update(users).set({ passwordHash: await hashPassword(newPassword), passwordSet: true, updatedAt: new Date() }).where(eq(users.id, userId));
  await revokeAllSessions(userId);
  await recordActivity(userId, 'password.reset', undefined, info.ip);
  await notify(userId, 'Password reset', 'Your password was reset and every device was signed out.', '/security');
}

/** Password check for destructive or sensitive actions. Accounts with no password (Clerk, OAuth) type their email. */
export async function confirmIdentity(userId: string, secret: string) {
  rateLimit('confirm', userId, 8, 600);
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw ApiError.notFound('User not found.');
  if (user.passwordSet && user.passwordHash !== 'clerk_managed') {
    if (!(await comparePassword(secret, user.passwordHash))) throw ApiError.of('WRONG_PASSWORD', 'Password is incorrect.', 403);
  } else if (normalizeEmail(secret) !== user.email) {
    throw ApiError.of('WRONG_PASSWORD', 'Type your account email address to confirm.', 403);
  }
  return user;
}

export async function changePassword(userId: string, current: string, next: string, keepSid: string | undefined, info: ClientInfo) {
  const user = await confirmIdentity(userId, current);
  if (user.passwordHash === 'clerk_managed') {
    throw ApiError.badRequest('This account signs in through Clerk. Change the password there.');
  }
  const problem = passwordProblem(next, user.email);
  if (problem) throw ApiError.of('WEAK_PASSWORD', problem, 422);
  await db.update(users).set({ passwordHash: await hashPassword(next), passwordSet: true, updatedAt: new Date() }).where(eq(users.id, userId));
  await revokeAllSessions(userId, keepSid);
  await recordActivity(userId, 'password.changed', 'Other devices were signed out', info.ip);
  await notify(userId, 'Password changed', 'Your password was changed. Other devices were signed out.', '/security');
}

/* ---- lifecycle ---- */

/** Password confirmed. Signs out everywhere and stops API keys (they check status); all data is kept. */
export async function deactivateAccount(userId: string, password: string) {
  await confirmIdentity(userId, password);
  await db.update(users).set({ status: 'deactivated', deactivatedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, userId));
  await revokeAllSessions(userId);
  await recordActivity(userId, 'account.deactivated');
}

/** Password confirmed. Removes the account and everything it owns (cascade); there is no grace period. */
export async function deleteAccount(userId: string, password: string) {
  await confirmIdentity(userId, password);
  await db.delete(users).where(eq(users.id, userId));
}
