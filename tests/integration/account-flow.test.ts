import { describe, it, expect, beforeEach } from 'vitest';
import { desc, eq, and } from 'drizzle-orm';
import { db } from '@/db/client';
import { devEmails, notes, aiProcessingJobs, users, userSessions, apiKeys, authTokens, invoices, paymentCards } from '@/db/schema';
import { resetRateLimits } from '@/server/security/rate-limit';
import { totpAt } from '@/server/security/totp';
import { decrypt } from '@/server/security/crypto';
import { req, setCookie } from '../helpers/api';
import { newId } from '@/server/security/crypto';

import { POST as register } from '@/app/api/v1/auth/register/route';
import { POST as login } from '@/app/api/v1/auth/login/route';
import { POST as logout } from '@/app/api/v1/auth/logout/route';
import { GET as me, PATCH as patchMe } from '@/app/api/v1/auth/me/route';
import { POST as forgot } from '@/app/api/v1/auth/forgot-password/route';
import { POST as reset } from '@/app/api/v1/auth/reset-password/route';
import { POST as verifyEmail } from '@/app/api/v1/auth/verify-email/route';
import { POST as resend } from '@/app/api/v1/auth/resend-verification/route';
import { POST as mfaVerify } from '@/app/api/v1/auth/mfa/verify/route';
import { POST as mfaSend } from '@/app/api/v1/auth/mfa/send-code/route';
import { GET as providers } from '@/app/api/v1/auth/providers/route';
import { GET as sessionsGet } from '@/app/api/v1/account/sessions/route';
import { DELETE as sessionDelete } from '@/app/api/v1/account/sessions/[id]/route';
import { POST as revokeOthers } from '@/app/api/v1/account/sessions/revoke-others/route';
import { POST as changePw } from '@/app/api/v1/account/password/route';
import { GET as keysGet, POST as keysPost } from '@/app/api/v1/account/api-keys/route';
import { DELETE as keyDelete } from '@/app/api/v1/account/api-keys/[id]/route';
import { GET as mfaStatus } from '@/app/api/v1/account/mfa/route';
import { POST as totpBegin, PUT as totpConfirm, DELETE as totpOff } from '@/app/api/v1/account/mfa/totp/route';
import { PUT as emailOtp } from '@/app/api/v1/account/mfa/email/route';
import { POST as recoveryNew } from '@/app/api/v1/account/mfa/recovery/route';
import { POST as deactivate } from '@/app/api/v1/account/deactivate/route';
import { DELETE as deleteAccount } from '@/app/api/v1/account/route';
import { GET as overview } from '@/app/api/v1/account/overview/route';
import { GET as activity } from '@/app/api/v1/account/activity/route';
import { GET as billingGet } from '@/app/api/v1/billing/route';
import { POST as planPost } from '@/app/api/v1/billing/plan/route';
import { POST as cancelPost } from '@/app/api/v1/billing/cancel/route';
import { POST as resumePost } from '@/app/api/v1/billing/resume/route';
import { POST as cardPost } from '@/app/api/v1/billing/cards/route';
import { GET as threadsGet, POST as threadsPost } from '@/app/api/v1/support/threads/route';
import { GET as threadGet, POST as threadReply, PATCH as threadPatch } from '@/app/api/v1/support/threads/[id]/route';
import { GET as notifGet, POST as notifPost } from '@/app/api/v1/notifications/route';
import { GET as analyticsGet } from '@/app/api/v1/analytics/route';
import { GET as notesGet, POST as notesPost } from '@/app/api/v1/notes/route';
import { POST as aiActions } from '@/app/api/v1/notes/[noteId]/ai/actions/route';

const PASSWORD = 'correct horse battery';
let counter = 0;
const uniqueEmail = (p = 'flow') => `${p}_${Date.now()}_${counter++}@example.com`;
const j = async (res: Response) => res.json();
const ctx = (params: Record<string, string> = {}) => ({ params });

async function lastMail(to: string) {
  const [m] = await db.select().from(devEmails).where(eq(devEmails.toEmail, to)).orderBy(desc(devEmails.createdAt)).limit(1);
  return m;
}
const tokenFromLink = (link: string) => new URL(link).searchParams.get('token')!;

async function signUp(opts: { plan?: string; email?: string; verify?: boolean } = {}) {
  const email = opts.email ?? uniqueEmail();
  const res = await register(req('/api/v1/auth/register', { body: { email, password: PASSWORD, name: 'Flow Tester', ...(opts.plan ? { plan: opts.plan } : {}) } }));
  expect(res.status).toBe(200);
  const body = await j(res);
  const cookie = setCookie(res, 'memora_session')!;
  if (opts.verify) {
    const mail = await lastMail(email);
    await verifyEmail(req('/api/v1/auth/verify-email', { body: { token: tokenFromLink(mail.link!) } }), ctx());
  }
  return { email, token: cookie, id: body.user.id as string };
}

beforeEach(() => resetRateLimits());

describe('sign up and login', () => {
  it('creates the account, signs in at once, stores a session row and sends a verification mail', async () => {
    const { email, token, id } = await signUp();
    expect(token).toBeTruthy();
    const [row] = await db.select().from(users).where(eq(users.id, id));
    expect(row.passwordHash).not.toContain(PASSWORD);
    expect(row.emailVerifiedAt).toBeNull();
    expect(row.plan).toBe('free');
    const sessions = await db.select().from(userSessions).where(eq(userSessions.userId, id));
    expect(sessions).toHaveLength(1);
    const mail = await lastMail(email);
    expect(mail.subject).toMatch(/Confirm your email/);
    // the raw token is not stored anywhere
    const stored = await db.select().from(authTokens).where(eq(authTokens.userId, id));
    expect(stored[0].tokenHash).not.toContain(tokenFromLink(mail.link!));
    const profile = await j(await me(req('/api/v1/auth/me', { token })));
    expect(profile.user.email).toBe(email);
    expect(profile.user.onboardedAt).toBeNull();
  });

  it('name is optional and a weak or duplicate signup is refused', async () => {
    const email = uniqueEmail();
    const ok = await register(req('/api/v1/auth/register', { body: { email, password: PASSWORD } }));
    expect(ok.status).toBe(200);
    expect((await j(ok)).user.name).toBe(email.split('@')[0]);
    const dup = await register(req('/api/v1/auth/register', { body: { email, password: PASSWORD } }));
    expect(dup.status).toBe(400);
    const weak = await register(req('/api/v1/auth/register', { body: { email: uniqueEmail(), password: 'password1' } }));
    expect(weak.status).toBe(422);
    const short = await register(req('/api/v1/auth/register', { body: { email: uniqueEmail(), password: 'short' } }));
    expect(short.status).toBe(400);
  });

  it('a plan chosen on Pricing starts that plan with a simulated card and invoice', async () => {
    const { id, token } = await signUp({ plan: 'plus' });
    const [u] = await db.select().from(users).where(eq(users.id, id));
    expect(u.plan).toBe('plus');
    const cards = await db.select().from(paymentCards).where(eq(paymentCards.userId, id));
    expect(cards).toHaveLength(1);
    expect(cards[0].last4).toBe('4242');
    expect(await db.select().from(invoices).where(eq(invoices.userId, id))).toHaveLength(1);
    const b = await j(await billingGet(req('/api/v1/billing', { token }), ctx()));
    expect(b.plan).toBe('plus');
  });

  it('login does not reveal whether the email exists', async () => {
    const { email } = await signUp();
    const wrong = await login(req('/api/v1/auth/login', { body: { email, password: 'nope-nope-nope' } }));
    const unknown = await login(req('/api/v1/auth/login', { body: { email: uniqueEmail('ghost'), password: 'nope-nope-nope' } }));
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect((await j(wrong)).error.message).toBe((await j(unknown)).error.message);
  });

  it('rate limits repeated login attempts', async () => {
    const email = uniqueEmail();
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await login(req('/api/v1/auth/login', { body: { email, password: 'wrong-wrong' } }))).status;
    expect(last).toBe(429);
  });

  it('logout revokes the server-side session so a copied cookie stops working', async () => {
    const { token } = await signUp();
    expect((await me(req('/api/v1/auth/me', { token }))).status).toBe(200);
    const out = await logout(req('/api/v1/auth/logout', { token, method: 'POST', body: {} }));
    expect(out.status).toBe(200);
    expect((await me(req('/api/v1/auth/me', { token }))).status).toBe(401);
  });

  it('requires a session: no cookie, no data', async () => {
    expect((await notesGet(req('/api/v1/notes'))).status).toBe(401);
    expect((await billingGet(req('/api/v1/billing'), ctx())).status).toBe(401);
  });
});

describe('email verification', () => {
  it('link verifies once; reuse and junk fail; resend works', async () => {
    const { email, token } = await signUp();
    const mail = await lastMail(email);
    const t = tokenFromLink(mail.link!);
    expect((await verifyEmail(req('/api/v1/auth/verify-email', { body: { token: 'junk' } }), ctx())).status).toBe(400);
    expect((await verifyEmail(req('/api/v1/auth/verify-email', { body: { token: t } }), ctx())).status).toBe(200);
    expect((await verifyEmail(req('/api/v1/auth/verify-email', { body: { token: t } }), ctx())).status).toBe(400);
    const profile = await j(await me(req('/api/v1/auth/me', { token })));
    expect(profile.user.emailVerifiedAt).not.toBeNull();

    const other = await signUp();
    const before = await db.select().from(devEmails).where(eq(devEmails.toEmail, other.email));
    expect((await resend(req('/api/v1/auth/resend-verification', { token: other.token, body: {} }), ctx())).status).toBe(200);
    const after = await db.select().from(devEmails).where(eq(devEmails.toEmail, other.email));
    expect(after.length).toBe(before.length + 1);
  });

  it('an expired verification link is refused', async () => {
    const { email, id } = await signUp();
    const t = tokenFromLink((await lastMail(email)).link!);
    await db.update(authTokens).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(authTokens.userId, id));
    expect((await verifyEmail(req('/api/v1/auth/verify-email', { body: { token: t } }), ctx())).status).toBe(400);
  });
});

describe('rule: API keys and emailed codes need a verified email', () => {
  it('refuses both until verified, then API keys work as Bearer on data routes only', async () => {
    const { token, email } = await signUp();
    const denied = await keysPost(req('/api/v1/account/api-keys', { token, body: { name: 'ci' } }), ctx());
    expect(denied.status).toBe(403);
    expect((await j(denied)).error.code).toBe('EMAIL_NOT_VERIFIED');
    expect((await emailOtp(req('/api/v1/account/mfa/email', { token, method: 'PUT', body: { enabled: true } }), ctx())).status).toBe(403);

    await verifyEmail(req('/api/v1/auth/verify-email', { body: { token: tokenFromLink((await lastMail(email)).link!) } }), ctx());
    const created = await keysPost(req('/api/v1/account/api-keys', { token, body: { name: 'ci' } }), ctx());
    expect(created.status).toBe(200);
    const { key } = (await j(created)).key;
    expect(key.startsWith('mk_')).toBe(true);
    const [row] = await db.select().from(apiKeys).where(eq(apiKeys.name, 'ci'));
    expect(row.keyHash).not.toContain(key.slice(3));

    // data route: accepted
    expect((await notesGet(req('/api/v1/notes', { bearer: key }))).status).toBe(200);
    // account route: refused
    expect((await keysGet(req('/api/v1/account/api-keys', { bearer: key }), ctx())).status).toBe(401);
    expect((await deleteAccount(req('/api/v1/account', { method: 'DELETE', bearer: key, body: { password: PASSWORD } }), ctx())).status).toBe(401);

    // free plan: one key only
    const second = await keysPost(req('/api/v1/account/api-keys', { token, body: { name: 'second' } }), ctx());
    expect(second.status).toBe(403);
    expect((await j(second)).error.code).toBe('PLAN_LIMIT');

    // revoke stops it
    const list = await j(await keysGet(req('/api/v1/account/api-keys', { token }), ctx()));
    expect((await keyDelete(req('/api/v1/account/api-keys/x', { token, method: 'DELETE' }), ctx({ id: list.keys[0].id }))).status).toBe(200);
    expect((await notesGet(req('/api/v1/notes', { bearer: key }))).status).toBe(401);
  });
});

describe('two-factor authentication', () => {
  it('authenticator app: setup, login needs a code, replay refused, recovery code works once', async () => {
    const { token, email, id } = await signUp({ verify: true });
    const begin = await j(await totpBegin(req('/api/v1/account/mfa/totp', { token, body: {} }), ctx()));
    expect(begin.secret).toMatch(/^[A-Z2-7]+$/);
    const [pending] = await db.select().from(users).where(eq(users.id, id));
    expect(pending.totpSecretEnc).not.toContain(begin.secret);
    expect(decrypt(pending.totpSecretEnc!)).toBe(begin.secret);
    expect(pending.totpEnabledAt).toBeNull();

    const bad = await totpConfirm(req('/api/v1/account/mfa/totp', { token, method: 'PUT', body: { code: '000000' } }), ctx());
    expect(bad.status).toBe(422);
    // use the previous 30s window so the login step below can use the next one without replaying
    const prev = totpAt(begin.secret, Date.now() - 30_000);
    const conf = await totpConfirm(req('/api/v1/account/mfa/totp', { token, method: 'PUT', body: { code: prev } }), ctx());
    expect(conf.status).toBe(200);
    const { recoveryCodes } = await j(conf);
    expect(recoveryCodes).toHaveLength(10);
    const hashed = await db.query.recoveryCodes.findMany({ where: (r, { eq }) => eq(r.userId, id) });
    expect(hashed.every((r) => !recoveryCodes.includes(r.codeHash))).toBe(true);

    // login now stops at two-factor and sets no session cookie
    const step1 = await login(req('/api/v1/auth/login', { body: { email, password: PASSWORD } }));
    const s1 = await j(step1);
    expect(s1.mfaRequired).toBe(true);
    expect(setCookie(step1, 'memora_session')).toBeUndefined();
    const mfaCookie = setCookie(step1, 'memora_mfa')!;

    // without the mfa cookie, verification is refused
    expect((await mfaVerify(req('/api/v1/auth/mfa/verify', { body: { method: 'totp', code: totpAt(begin.secret, Date.now()) } }))).status).toBe(401);
    // wrong code
    expect((await mfaVerify(req('/api/v1/auth/mfa/verify', { cookies: { memora_mfa: mfaCookie }, body: { method: 'totp', code: '123456' } }))).status).toBe(401);
    // right code (current window)
    const good = await mfaVerify(req('/api/v1/auth/mfa/verify', { cookies: { memora_mfa: mfaCookie }, body: { method: 'totp', code: totpAt(begin.secret, Date.now()) } }));
    expect(good.status).toBe(200);
    expect(setCookie(good, 'memora_session')).toBeTruthy();
    // replaying the same code is refused
    expect((await mfaVerify(req('/api/v1/auth/mfa/verify', { cookies: { memora_mfa: mfaCookie }, body: { method: 'totp', code: totpAt(begin.secret, Date.now()) } }))).status).toBe(401);

    // recovery code: works once
    const again = await login(req('/api/v1/auth/login', { body: { email, password: PASSWORD } }));
    const mc = setCookie(again, 'memora_mfa')!;
    const rc = await mfaVerify(req('/api/v1/auth/mfa/verify', { cookies: { memora_mfa: mc }, body: { method: 'recovery', code: recoveryCodes[0] } }));
    expect(rc.status).toBe(200);
    const reuse = await mfaVerify(req('/api/v1/auth/mfa/verify', { cookies: { memora_mfa: mc }, body: { method: 'recovery', code: recoveryCodes[0] } }));
    expect(reuse.status).toBe(401);
    const st = await j(await mfaStatus(req('/api/v1/account/mfa', { token }), ctx()));
    expect(st).toEqual({ totp: true, emailOtp: false, recoveryRemaining: 9 });

    // turning it off or regenerating codes needs the password
    expect((await recoveryNew(req('/api/v1/account/mfa/recovery', { token, body: { password: 'wrong-pass' } }), ctx())).status).toBe(403);
    expect((await totpOff(req('/api/v1/account/mfa/totp', { token, method: 'DELETE', body: { password: 'wrong-pass' } }), ctx())).status).toBe(403);
    expect((await totpOff(req('/api/v1/account/mfa/totp', { token, method: 'DELETE', body: { password: PASSWORD } }), ctx())).status).toBe(200);
    const plain = await j(await login(req('/api/v1/auth/login', { body: { email, password: PASSWORD } })));
    expect(plain.mfaRequired).toBeUndefined();
  });

  it('emailed code: on for verified users, sent to the mailbox, single use', async () => {
    const { token, email } = await signUp({ verify: true });
    expect((await emailOtp(req('/api/v1/account/mfa/email', { token, method: 'PUT', body: { enabled: true } }), ctx())).status).toBe(200);
    const step1 = await login(req('/api/v1/auth/login', { body: { email, password: PASSWORD } }));
    expect((await j(step1)).methods).toContain('email');
    const mc = setCookie(step1, 'memora_mfa')!;
    expect((await mfaSend(req('/api/v1/auth/mfa/send-code', { cookies: { memora_mfa: mc }, body: {} }))).status).toBe(200);
    const mail = await lastMail(email);
    const code = mail.subject.match(/(\d{6})/)![1];
    expect((await mfaVerify(req('/api/v1/auth/mfa/verify', { cookies: { memora_mfa: mc }, body: { method: 'email', code: '000000' } }))).status).toBe(401);
    expect((await mfaVerify(req('/api/v1/auth/mfa/verify', { cookies: { memora_mfa: mc }, body: { method: 'email', code } }))).status).toBe(200);
    expect((await mfaVerify(req('/api/v1/auth/mfa/verify', { cookies: { memora_mfa: mc }, body: { method: 'email', code } }))).status).toBe(401);
  });

  it('limits failed attempts to five per window', async () => {
    const { token, email } = await signUp({ verify: true });
    await emailOtp(req('/api/v1/account/mfa/email', { token, method: 'PUT', body: { enabled: true } }), ctx());
    const mc = setCookie(await login(req('/api/v1/auth/login', { body: { email, password: PASSWORD } })), 'memora_mfa')!;
    let status = 0;
    for (let i = 0; i < 7; i++) status = (await mfaVerify(req('/api/v1/auth/mfa/verify', { cookies: { memora_mfa: mc }, body: { method: 'email', code: '111111' } }))).status;
    expect(status).toBe(429);
  });
});

describe('password recovery and change', () => {
  it('reset answers the same for unknown emails, link works once, and signs out everywhere', async () => {
    const { email, token } = await signUp();
    const known = await forgot(req('/api/v1/auth/forgot-password', { body: { email } }), ctx());
    const unknown = await forgot(req('/api/v1/auth/forgot-password', { body: { email: uniqueEmail('ghost') } }), ctx());
    expect(known.status).toBe(200);
    expect(await j(known)).toEqual(await j(unknown));

    const mail = await lastMail(email);
    expect(mail.subject).toMatch(/Reset your Memora password/);
    const t = tokenFromLink(mail.link!);
    // a rejected password does not burn the link
    expect((await reset(req('/api/v1/auth/reset-password', { body: { token: t, password: 'password1' } }), ctx())).status).toBe(422);
    expect((await reset(req('/api/v1/auth/reset-password', { body: { token: t, password: 'a brand new passphrase' } }), ctx())).status).toBe(200);
    expect((await reset(req('/api/v1/auth/reset-password', { body: { token: t, password: 'another passphrase' } }), ctx())).status).toBe(400);

    expect((await me(req('/api/v1/auth/me', { token }))).status).toBe(401); // signed out everywhere
    expect((await login(req('/api/v1/auth/login', { body: { email, password: PASSWORD } }))).status).toBe(401);
    expect((await login(req('/api/v1/auth/login', { body: { email, password: 'a brand new passphrase' } }))).status).toBe(200);
  });

  it('change password needs the current one and keeps only this session', async () => {
    const { email, token } = await signUp();
    const second = setCookie(await login(req('/api/v1/auth/login', { body: { email, password: PASSWORD } })), 'memora_session')!;
    expect((await changePw(req('/api/v1/account/password', { token, body: { currentPassword: 'wrong-wrong', newPassword: 'fresh passphrase 1' } }), ctx())).status).toBe(403);
    expect((await changePw(req('/api/v1/account/password', { token, body: { currentPassword: PASSWORD, newPassword: 'fresh passphrase 1' } }), ctx())).status).toBe(200);
    expect((await me(req('/api/v1/auth/me', { token }))).status).toBe(200);
    expect((await me(req('/api/v1/auth/me', { token: second }))).status).toBe(401);
  });
});

describe('sessions', () => {
  it('lists sessions, marks the current one and revokes others', async () => {
    const { email, token } = await signUp();
    const other = setCookie(await login(req('/api/v1/auth/login', { body: { email, password: PASSWORD }, headers: { 'user-agent': 'OtherBrowser/1' } })), 'memora_session')!;
    const list = (await j(await sessionsGet(req('/api/v1/account/sessions', { token }), ctx()))).sessions;
    expect(list).toHaveLength(2);
    expect(list.filter((s: any) => s.current)).toHaveLength(1);
    const target = list.find((s: any) => !s.current);
    expect((await sessionDelete(req('/api/v1/account/sessions/x', { token, method: 'DELETE' }), ctx({ id: target.id }))).status).toBe(200);
    expect((await me(req('/api/v1/auth/me', { token: other }))).status).toBe(401);
    expect((await me(req('/api/v1/auth/me', { token }))).status).toBe(200);
    const third = setCookie(await login(req('/api/v1/auth/login', { body: { email, password: PASSWORD } })), 'memora_session')!;
    await revokeOthers(req('/api/v1/account/sessions/revoke-others', { token, body: {} }), ctx());
    expect((await me(req('/api/v1/auth/me', { token: third }))).status).toBe(401);
    expect((await me(req('/api/v1/auth/me', { token }))).status).toBe(200);
  });

  it("cannot revoke another user's session", async () => {
    const a = await signUp();
    const b = await signUp();
    const [sa] = await db.select().from(userSessions).where(eq(userSessions.userId, a.id));
    expect((await sessionDelete(req('/api/v1/account/sessions/x', { token: b.token, method: 'DELETE' }), ctx({ id: sa.id }))).status).toBe(404);
  });
});

describe('onboarding, overview and checklist', () => {
  it('step progress is saved and only moves forward; finishing sets the flag', async () => {
    const { token } = await signUp();
    const s2 = await j(await patchMe(req('/api/v1/auth/me', { token, method: 'PATCH', body: { onboardingStep: 2, preferences: { organization: 'Acme', roleTitle: 'PM', theme: 'dark' } } })));
    expect(s2.user.onboardingStep).toBe(2);
    expect(s2.user.preferences).toMatchObject({ organization: 'Acme', theme: 'dark' });
    const back = await j(await patchMe(req('/api/v1/auth/me', { token, method: 'PATCH', body: { onboardingStep: 1 } })));
    expect(back.user.onboardingStep).toBe(2);
    const ws = await j(await patchMe(req('/api/v1/auth/me', { token, method: 'PATCH', body: { onboardingStep: 3, firstNotebook: 'Inbox', preferences: { workspaceName: 'Acme HQ' } } })));
    expect(ws.user.preferences.workspaceName).toBe('Acme HQ');
    const done = await j(await patchMe(req('/api/v1/auth/me', { token, method: 'PATCH', body: { onboarded: true } })));
    expect(done.user.onboardedAt).not.toBeNull();

    const o = await j(await overview(req('/api/v1/account/overview', { token }), ctx()));
    expect(o.plan.key).toBe('free');
    expect(o.checklist.find((c: any) => c.id === 'workspace').done).toBe(true);
    expect(o.checklist.find((c: any) => c.id === 'verify').done).toBe(false);
    expect(o.checklist.find((c: any) => c.id === 'note').done).toBe(false);
    expect(o.activity.map((a: any) => a.label)).toContain('Onboarding finished');
    const acts = (await j(await activity(req('/api/v1/account/activity', { token }), ctx()))).events;
    expect(acts.length).toBeGreaterThan(1);

    await notesPost(req('/api/v1/notes', { token, body: { title: 'First', content: '<p>x</p>', plainText: 'x' } }));
    const o2 = await j(await overview(req('/api/v1/account/overview', { token }), ctx()));
    expect(o2.checklist.find((c: any) => c.id === 'note').done).toBe(true);
    expect(o2.usage.notes).toBe(1);

    const an = await j(await analyticsGet(req('/api/v1/analytics?days=7', { token }), ctx()));
    expect(an.series).toHaveLength(7);
    expect(an.totals.notesCreated).toBe(1);
  });
});

describe('billing is simulated and plans are usage limits', () => {
  it('paid plans need a card, store only brand and last four, and invoice', async () => {
    const { token, id } = await signUp();
    const noCard = await planPost(req('/api/v1/billing/plan', { token, body: { plan: 'plus' } }), ctx());
    expect(noCard.status).toBe(402);
    expect((await cardPost(req('/api/v1/billing/cards', { token, body: { number: '4242 4242 4242 4241', expMonth: 12, expYear: 2099 } }), ctx())).status).toBe(422);
    const add = await cardPost(req('/api/v1/billing/cards', { token, body: { number: '4242 4242 4242 4242', expMonth: 12, expYear: 2099 } }), ctx());
    expect(add.status).toBe(200);
    const [card] = await db.select().from(paymentCards).where(eq(paymentCards.userId, id));
    expect(JSON.stringify(card)).not.toContain('4242424242424242');
    expect(card).toMatchObject({ brand: 'Visa', last4: '4242' });
    expect((await planPost(req('/api/v1/billing/plan', { token, body: { plan: 'pro' } }), ctx())).status).toBe(200);
    const b = await j(await billingGet(req('/api/v1/billing', { token }), ctx()));
    expect(b.plan).toBe('pro');
    expect(b.invoices[0].amountCents).toBe(1500);
    expect(b.invoices[0].number).toMatch(/^SIM-/);
    // cancel at period end then resume
    expect((await cancelPost(req('/api/v1/billing/cancel', { token, body: {} }), ctx())).status).toBe(200);
    expect((await j(await billingGet(req('/api/v1/billing', { token }), ctx()))).subscription.cancelAtPeriodEnd).toBe(true);
    expect((await resumePost(req('/api/v1/billing/resume', { token, body: {} }), ctx())).status).toBe(200);
    expect((await planPost(req('/api/v1/billing/plan', { token, body: { plan: 'pro' } }), ctx())).status).toBe(409);
  });

  it('Free limits notes, AI runs; paid tiers raise them; a downgrade is refused while over the limit', async () => {
    const { token, id } = await signUp();
    await db.insert(notes).values(Array.from({ length: 100 }, (_, i) => ({ id: newId('note'), ownerId: id, title: `n${i}` })));
    const blocked = await notesPost(req('/api/v1/notes', { token, body: { title: 'one too many' } }));
    expect(blocked.status).toBe(403);
    expect((await j(blocked)).error.code).toBe('PLAN_LIMIT');

    await cardPost(req('/api/v1/billing/cards', { token, body: { number: '4242424242424242', expMonth: 12, expYear: 2099 } }), ctx());
    await planPost(req('/api/v1/billing/plan', { token, body: { plan: 'plus' } }), ctx());
    expect((await notesPost(req('/api/v1/notes', { token, body: { title: 'now fine' } }))).status).toBe(201);

    // AI runs: fill the monthly allowance, the next call is refused before any provider is used
    const [first] = await db.select().from(notes).where(eq(notes.ownerId, id)).limit(1);
    await db.insert(aiProcessingJobs).values(Array.from({ length: 300 }, () => ({ id: newId('ai'), noteId: first.id, userId: id, operation: 'summarize', status: 'completed', sourceVersion: 1, modelIdentifier: 'mock' })));
    const ai = await aiActions(req(`/api/v1/notes/${first.id}/ai/actions`, { token, body: {} }), { params: { noteId: first.id } });
    expect(ai.status).toBe(403);
    expect((await j(ai)).error.code).toBe('PLAN_LIMIT');
    await planPost(req('/api/v1/billing/plan', { token, body: { plan: 'pro' } }), ctx());
    const ok = await aiActions(req(`/api/v1/notes/${first.id}/ai/actions`, { token, body: {} }), { params: { noteId: first.id } });
    expect(ok.status).toBe(200);

    // downgrade to Free is refused while there are 101 notes
    const down = await planPost(req('/api/v1/billing/plan', { token, body: { plan: 'free' } }), ctx());
    expect(down.status).toBe(409);
    expect((await j(down)).error.code).toBe('PLAN_LIMIT');
  });
});

describe('support, notifications', () => {
  it('threads: create, reply, close, reopen, and stay private to their owner', async () => {
    const a = await signUp();
    const b = await signUp();
    const created = await j(await threadsPost(req('/api/v1/support/threads', { token: a.token, body: { subject: 'Help', body: 'Cannot share' } }), ctx()));
    const id = created.thread.id;
    const detail = await j(await threadGet(req(`/api/v1/support/threads/${id}`, { token: a.token }), ctx({ id })));
    expect(detail.messages.map((m: any) => m.author)).toEqual(['user', 'support']);
    expect((await threadReply(req(`/api/v1/support/threads/${id}`, { token: a.token, body: { body: 'More info' } }), ctx({ id }))).status).toBe(200);
    expect((await threadPatch(req(`/api/v1/support/threads/${id}`, { token: a.token, method: 'PATCH', body: { status: 'closed' } }), ctx({ id }))).status).toBe(200);
    expect((await threadReply(req(`/api/v1/support/threads/${id}`, { token: a.token, body: { body: 'late' } }), ctx({ id }))).status).toBe(409);
    expect((await threadPatch(req(`/api/v1/support/threads/${id}`, { token: a.token, method: 'PATCH', body: { status: 'open' } }), ctx({ id }))).status).toBe(200);
    expect((await threadGet(req(`/api/v1/support/threads/${id}`, { token: b.token }), ctx({ id }))).status).toBe(404);
    expect((await j(await threadsGet(req('/api/v1/support/threads', { token: b.token }), ctx()))).threads).toHaveLength(0);
  });

  it('notifications: welcome alert, mark all read', async () => {
    const { token } = await signUp();
    const n1 = await j(await notifGet(req('/api/v1/notifications', { token }), ctx()));
    expect(n1.unread).toBeGreaterThan(0);
    await notifPost(req('/api/v1/notifications', { token, body: {} }), ctx());
    expect((await j(await notifGet(req('/api/v1/notifications', { token }), ctx()))).unread).toBe(0);
  });

  it('providers endpoint lists only configured OAuth providers', async () => {
    const none = await j(await providers());
    expect(none.providers).toEqual([]);
    process.env.GITHUB_CLIENT_ID = 'x';
    process.env.GITHUB_CLIENT_SECRET = 'y';
    expect((await j(await providers())).providers).toEqual(['github']);
    delete process.env.GITHUB_CLIENT_ID;
    delete process.env.GITHUB_CLIENT_SECRET;
  });
});

describe('rule: destructive actions need password confirmation', () => {
  it('deactivation signs out everywhere, stops API keys, keeps data; login offers reactivation', async () => {
    const { token, email, id } = await signUp({ verify: true });
    const other = setCookie(await login(req('/api/v1/auth/login', { body: { email, password: PASSWORD } })), 'memora_session')!;
    const key = (await j(await keysPost(req('/api/v1/account/api-keys', { token, body: { name: 'k' } }), ctx()))).key.key;
    await notesPost(req('/api/v1/notes', { token, body: { title: 'keep me' } }));

    expect((await deactivate(req('/api/v1/account/deactivate', { token, body: { password: 'wrong-wrong' } }), ctx())).status).toBe(403);
    expect((await me(req('/api/v1/auth/me', { token }))).status).toBe(200);
    expect((await deactivate(req('/api/v1/account/deactivate', { token, body: { password: PASSWORD } }), ctx())).status).toBe(200);

    expect((await me(req('/api/v1/auth/me', { token }))).status).toBe(401);
    expect((await me(req('/api/v1/auth/me', { token: other }))).status).toBe(401);
    expect((await notesGet(req('/api/v1/notes', { bearer: key }))).status).toBe(401);
    expect(await db.select().from(notes).where(eq(notes.ownerId, id))).toHaveLength(1); // data kept

    const plain = await login(req('/api/v1/auth/login', { body: { email, password: PASSWORD } }));
    expect(plain.status).toBe(403);
    expect((await j(plain)).error.code).toBe('ACCOUNT_DEACTIVATED');
    expect(setCookie(plain, 'memora_session')).toBeUndefined();
    // a wrong password still looks like any other failure
    expect((await login(req('/api/v1/auth/login', { body: { email, password: 'wrong-wrong', reactivate: true } }))).status).toBe(401);
    const back = await login(req('/api/v1/auth/login', { body: { email, password: PASSWORD, reactivate: true } }));
    expect(back.status).toBe(200);
    const t2 = setCookie(back, 'memora_session')!;
    expect((await me(req('/api/v1/auth/me', { token: t2 }))).status).toBe(200);
    expect((await notesGet(req('/api/v1/notes', { bearer: key }))).status).toBe(200); // key works again once active
  });

  it('deletion needs the password, removes everything, and cannot be undone', async () => {
    const { token, email, id } = await signUp({ verify: true });
    await notesPost(req('/api/v1/notes', { token, body: { title: 'gone soon' } }));
    expect((await deleteAccount(req('/api/v1/account', { token, method: 'DELETE', body: { password: 'DELETE' } }), ctx())).status).toBe(403);
    expect((await deleteAccount(req('/api/v1/account', { token, method: 'DELETE', body: { password: PASSWORD } }), ctx())).status).toBe(200);
    expect(await db.select().from(users).where(eq(users.id, id))).toHaveLength(0);
    expect(await db.select().from(notes).where(eq(notes.ownerId, id))).toHaveLength(0);
    expect(await db.select().from(userSessions).where(eq(userSessions.userId, id))).toHaveLength(0);
    expect((await me(req('/api/v1/auth/me', { token }))).status).toBe(401);
    expect((await login(req('/api/v1/auth/login', { body: { email, password: PASSWORD } }))).status).toBe(401);
  });

  it('a no-password account (Clerk or OAuth) confirms by typing its email', async () => {
    const { token, email, id } = await signUp();
    await db.update(users).set({ passwordSet: false }).where(eq(users.id, id));
    expect((await deactivate(req('/api/v1/account/deactivate', { token, body: { password: PASSWORD } }), ctx())).status).toBe(403);
    expect((await changePw(req('/api/v1/account/password', { token, body: { currentPassword: email, newPassword: 'fresh passphrase 2' } }), ctx())).status).toBe(200);
  });
});
