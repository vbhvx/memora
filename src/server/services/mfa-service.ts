import { randomBytes } from 'node:crypto';
import { and, count, eq, isNull } from 'drizzle-orm';
import { db } from '@/db/client';
import { recoveryCodes, users } from '@/db/schema';
import { ApiError } from '../errors/api-error';
import { ClientInfo } from '../auth/session';
import { decrypt, encrypt, hashToken, newId } from '../security/crypto';
import { rateLimit } from '../security/rate-limit';
import { generateTotpSecret, totpUri, verifyTotp } from '../security/totp';
import { otpMail, sendMail } from '../mail';
import { confirmIdentity, finishLogin, requireVerifiedEmail } from './identity-service';
import { recordActivity } from './events';
import { issueOtp, verifyOtp } from './token-service';

export type MfaMethod = 'totp' | 'email' | 'recovery';

const hashRecovery = (code: string) => hashToken(`recovery:${code.trim().toLowerCase()}`);

function newRecoveryCodes(): string[] {
  return Array.from({ length: 10 }, () => {
    const hex = randomBytes(5).toString('hex');
    return `${hex.slice(0, 5)}-${hex.slice(5)}`;
  });
}

async function storeRecoveryCodes(userId: string): Promise<string[]> {
  const codes = newRecoveryCodes();
  await db.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
  await db.insert(recoveryCodes).values(codes.map((c) => ({ id: newId('rc'), userId, codeHash: hashRecovery(c) })));
  return codes; // plaintext is shown once; only hashes are stored
}

const getUser = async (userId: string) => {
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  if (!u) throw ApiError.notFound('User not found.');
  return u;
};

export async function mfaStatus(userId: string) {
  const user = await getUser(userId);
  let recoveryRemaining = 0;
  if (user.totpEnabledAt) {
    const [c] = await db
      .select({ c: count() })
      .from(recoveryCodes)
      .where(and(eq(recoveryCodes.userId, userId), isNull(recoveryCodes.usedAt)));
    recoveryRemaining = c?.c ?? 0;
  }
  return { totp: !!user.totpEnabledAt, emailOtp: user.emailOtpEnabled, recoveryRemaining };
}

/** Starts authenticator setup. The secret is saved encrypted but is inert until a code confirms it. */
export async function beginTotpSetup(userId: string) {
  const user = await getUser(userId);
  if (user.totpEnabledAt) throw ApiError.conflict('Authenticator app is already on.');
  const secret = generateTotpSecret();
  await db.update(users).set({ totpSecretEnc: encrypt(secret) }).where(eq(users.id, userId));
  return { secret, uri: totpUri(secret, user.email) };
}

/** Refuses a time step that was already used (replay). In process memory, like the rate limits. */
const usedSteps = new Map<string, number>();
function acceptStep(userId: string, step: number | null): boolean {
  if (step === null) return false;
  if ((usedSteps.get(userId) ?? -1) >= step) return false;
  usedSteps.set(userId, step);
  return true;
}

export async function confirmTotpSetup(userId: string, code: string): Promise<string[]> {
  rateLimit('totp-setup', userId, 10, 600);
  const user = await getUser(userId);
  if (!user.totpSecretEnc || user.totpEnabledAt) throw ApiError.conflict('Start setup again.');
  if (!acceptStep(userId, verifyTotp(decrypt(user.totpSecretEnc), code))) {
    throw ApiError.of('INVALID_CODE', 'That code is not right. Check your authenticator app and try again.', 422);
  }
  await db.update(users).set({ totpEnabledAt: new Date() }).where(eq(users.id, userId));
  await recordActivity(userId, 'mfa.totp_enabled');
  return storeRecoveryCodes(userId);
}

export async function regenerateRecoveryCodes(userId: string, password: string): Promise<string[]> {
  await confirmIdentity(userId, password);
  const status = await mfaStatus(userId);
  if (!status.totp) throw ApiError.conflict('Turn on the authenticator app first.');
  await recordActivity(userId, 'mfa.recovery_regenerated');
  return storeRecoveryCodes(userId);
}

export async function disableTotp(userId: string, password: string) {
  await confirmIdentity(userId, password);
  await db.update(users).set({ totpSecretEnc: null, totpEnabledAt: null }).where(eq(users.id, userId));
  await db.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
  await recordActivity(userId, 'mfa.totp_disabled');
}

export async function setEmailOtp(userId: string, enabled: boolean) {
  if (enabled) await requireVerifiedEmail(userId, 'turn on emailed codes');
  await db.update(users).set({ emailOtpEnabled: enabled }).where(eq(users.id, userId));
  await recordActivity(userId, enabled ? 'mfa.email_enabled' : 'mfa.email_disabled');
}

/** Sends the sign-in code for a login that is waiting on two-factor. Needs a verified email. */
export async function sendEmailOtp(userId: string) {
  await requireVerifiedEmail(userId, 'receive emailed codes');
  rateLimit('otp-send', userId, 5, 600);
  const user = await getUser(userId);
  if (!user.emailOtpEnabled) throw ApiError.conflict('Emailed codes are not turned on.');
  await sendMail(otpMail(user.email, await issueOtp(userId)));
}

/** Completes a login that stopped at two-factor. 5 tries per 10 minutes per user across all methods. */
export async function completeMfa(userId: string, method: MfaMethod, code: string, info: ClientInfo) {
  rateLimit('mfa', userId, 5, 600);
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  const fail = () => ApiError.of('INVALID_CODE', 'That code is not valid. Check it and try again.', 401);
  if (!user || user.status !== 'active') throw fail();

  let good = false;
  if (method === 'totp' && user.totpEnabledAt && user.totpSecretEnc) {
    good = acceptStep(userId, verifyTotp(decrypt(user.totpSecretEnc), code));
  } else if (method === 'email' && user.emailOtpEnabled) {
    good = await verifyOtp(userId, code);
  } else if (method === 'recovery') {
    const used = await db
      .update(recoveryCodes)
      .set({ usedAt: new Date() })
      .where(and(eq(recoveryCodes.userId, userId), eq(recoveryCodes.codeHash, hashRecovery(code)), isNull(recoveryCodes.usedAt)))
      .returning({ id: recoveryCodes.id });
    good = used.length === 1;
    if (good) await recordActivity(userId, 'mfa.recovery_used');
  }
  if (!good) throw fail();
  return finishLogin(user, info);
}
