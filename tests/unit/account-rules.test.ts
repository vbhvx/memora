import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { withinLimit, PLANS, isPlanKey, planOf } from '@/lib/plans';
import { passwordProblem } from '@/server/auth/password-policy';
import { decrypt, encrypt, hashToken, randomToken } from '@/server/security/crypto';
import { rateLimit, resetRateLimits } from '@/server/security/rate-limit';
import { base32Decode, base32Encode, generateTotpSecret, totpAt, verifyTotp } from '@/server/security/totp';
import { detectBrand, luhnValid } from '@/server/services/billing-service';
import { searchArticles } from '@/lib/help-articles';
import { safeNext } from '@/lib/safe-next';
import { TEMPLATES, templateBody } from '@/lib/templates';
import middleware from '@/middleware';

const call = (path: string, init: { method?: string; headers?: Record<string, string> } = {}) =>
  middleware(new NextRequest(`http://localhost${path}`, { method: init.method ?? 'GET', headers: init.headers }), {} as any) as Response;

describe('plans', () => {
  it('has Free plus two paid tiers with rising limits', () => {
    expect(Object.keys(PLANS)).toEqual(['free', 'plus', 'pro']);
    expect(PLANS.free.priceCents).toBe(0);
    expect(PLANS.plus.limits.notes!).toBeGreaterThan(PLANS.free.limits.notes!);
    expect(PLANS.pro.limits.notes).toBeNull();
    expect(PLANS.pro.limits.apiKeys!).toBeGreaterThan(PLANS.plus.limits.apiKeys!);
  });
  it('enforces limits and treats null as unlimited', () => {
    expect(withinLimit('free', 'notes', 99)).toBe(true);
    expect(withinLimit('free', 'notes', 100)).toBe(false);
    expect(withinLimit('pro', 'notes', 1_000_000)).toBe(true);
  });
  it('falls back to Free for unknown plan keys', () => {
    expect(isPlanKey('gold')).toBe(false);
    expect(planOf('gold').key).toBe('free');
  });
});

describe('password policy', () => {
  it('requires 8+ characters and rejects common or email-equal passwords', () => {
    expect(passwordProblem('short')).toMatch(/8 characters/);
    expect(passwordProblem('password1')).toMatch(/common/);
    expect(passwordProblem('someone@example.com', 'someone@example.com')).toMatch(/email/);
    expect(passwordProblem('a long enough one')).toBeNull();
  });
});

describe('crypto', () => {
  it('hashes tokens deterministically without exposing them', () => {
    const t = randomToken();
    expect(hashToken(t)).toBe(hashToken(t));
    expect(hashToken(t)).not.toContain(t);
    expect(hashToken(t)).not.toBe(hashToken(`${t}x`));
  });
  it('encrypts and decrypts, and rejects tampering', () => {
    const sealed = encrypt('JBSWY3DPEHPK3PXP');
    expect(sealed).not.toContain('JBSWY3DP');
    expect(decrypt(sealed)).toBe('JBSWY3DPEHPK3PXP');
    expect(() => decrypt(sealed.slice(0, -2) + 'AA')).toThrow();
  });
});

describe('rate limiting', () => {
  beforeEach(() => resetRateLimits());
  it('blocks after the limit within a window', () => {
    for (let i = 0; i < 3; i++) rateLimit('t', 'k', 3, 60);
    expect(() => rateLimit('t', 'k', 3, 60)).toThrow(/Too many/);
    expect(() => rateLimit('t', 'other', 3, 60)).not.toThrow();
  });
});

describe('TOTP (RFC 6238)', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  it('matches the RFC test vectors (last six digits)', () => {
    expect(totpAt(secret, 59_000)).toBe('287082');
    expect(totpAt(secret, 1_111_111_109_000)).toBe('081804');
    expect(totpAt(secret, 2_000_000_000_000)).toBe('279037');
  });
  it('accepts one step either side, rejects others and malformed codes', () => {
    const now = 1_700_000_000_000;
    expect(verifyTotp(secret, totpAt(secret, now), now)).not.toBeNull();
    expect(verifyTotp(secret, totpAt(secret, now - 30_000), now)).not.toBeNull();
    expect(verifyTotp(secret, totpAt(secret, now - 90_000), now)).toBeNull();
    expect(verifyTotp(secret, 'abcdef', now)).toBeNull();
  });
  it('round-trips base32', () => {
    const s = generateTotpSecret();
    expect(base32Encode(base32Decode(s))).toBe(s);
  });
});

describe('billing helpers (simulated)', () => {
  it('validates card numbers with Luhn and detects the brand', () => {
    expect(luhnValid('4242424242424242')).toBe(true);
    expect(luhnValid('4242424242424241')).toBe(false);
    expect(detectBrand('4242424242424242')).toBe('Visa');
    expect(detectBrand('5555555555554444')).toBe('Mastercard');
  });
});

describe('help and templates', () => {
  it('searches articles by every word', () => {
    expect(searchArticles('recovery')).toHaveLength(1);
    expect(searchArticles('tasks approval')[0].id).toBe('ai-actions');
    expect(searchArticles('zzzzzz')).toHaveLength(0);
    expect(searchArticles('').length).toBeGreaterThan(5);
  });
  it('builds an escaped note body from a template', () => {
    const t = { ...TEMPLATES[0], lines: ['<b>x</b>', 'y'] };
    expect(templateBody(t).content).toBe('<p>&lt;b&gt;x&lt;/b&gt;</p><p>y</p>');
    expect(templateBody(t).plainText).toBe('<b>x</b>\ny');
  });
});

describe('safeNext (open redirect guard)', () => {
  it('keeps same-site paths and rejects everything else', () => {
    expect(safeNext('/notes?x=1')).toBe('/notes?x=1');
    expect(safeNext('//evil.example')).toBe('/');
    expect(safeNext('https://evil.example')).toBe('/');
    expect(safeNext('/\\evil')).toBe('/');
    expect(safeNext('/login')).toBe('/');
    expect(safeNext(null)).toBe('/');
  });
});

describe('middleware rules', () => {
  it('sends logged-out visitors on a protected page to login with a way back', () => {
    const res = call('/tasks?status=todo');
    expect(res.status).toBe(307);
    const loc = new URL(res.headers.get('location')!);
    expect(loc.pathname).toBe('/login');
    expect(loc.searchParams.get('next')).toBe('/tasks?status=todo');
    expect(new URL(call('/billing').headers.get('location')!).searchParams.get('next')).toBe('/billing');
  });
  it('lets a visitor with a session cookie through (the layout checks it for real)', () => {
    expect(call('/tasks', { headers: { cookie: 'memora_session=abc' } }).headers.get('location')).toBeNull();
  });
  it('shows the landing page at / only when logged out', () => {
    expect(call('/').headers.get('x-middleware-rewrite')).toContain('/landing/index.html');
    expect(call('/', { headers: { cookie: 'memora_session=abc' } }).headers.get('x-middleware-rewrite')).toBeNull();
  });
  it('keeps the plan when the landing sign-up link maps to the built-in form', () => {
    expect(new URL(call('/sign-up?plan=plus').headers.get('location')!).search).toBe('?plan=plus');
  });
  it('refuses cross-origin state-changing API calls but not GETs or Bearer calls', () => {
    const blocked = call('/api/v1/notes', { method: 'POST', headers: { origin: 'https://evil.example', host: 'localhost', cookie: 'memora_session=abc' } });
    expect(blocked.status).toBe(403);
    expect(call('/api/v1/notes', { method: 'POST', headers: { origin: 'http://localhost', host: 'localhost' } }).status).toBe(200);
    expect(call('/api/v1/notes', { method: 'POST', headers: { origin: 'https://evil.example', host: 'localhost', authorization: 'Bearer mk_x' } }).status).toBe(200);
    expect(call('/api/v1/notes', { method: 'GET', headers: { origin: 'https://evil.example', host: 'localhost' } }).status).toBe(200);
  });
});
