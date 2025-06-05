'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Page, Card, field, btn, btnGhost, btnDanger, fmtDate } from '@/components/ui/Page';
import { useToast } from '@/components/ui/Toast';
import { apiFetch } from '@/lib/api-client';

interface Mfa { totp: boolean; emailOtp: boolean; recoveryRemaining: number }
interface Sess { id: string; userAgent: string | null; ip: string | null; lastSeenAt: string; current: boolean }
interface Key { id: string; name: string; prefix: string; lastUsedAt: string | null; createdAt: string }

export default function SecurityPage() {
  const { user, refreshUser } = useAuth();
  const toast = useToast();
  const [mfa, setMfa] = useState<Mfa | null>(null);
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [confirm, setConfirm] = useState('');
  const [pw, setPw] = useState({ current: '', next: '' });
  const [sessions, setSessions] = useState<Sess[]>([]);
  const [keys, setKeys] = useState<Key[]>([]);
  const [keyName, setKeyName] = useState('');
  const [newKey, setNewKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [m, s, k] = await Promise.all([
      apiFetch<Mfa>('/api/v1/account/mfa'),
      apiFetch<{ sessions: Sess[] }>('/api/v1/account/sessions'),
      apiFetch<{ keys: Key[] }>('/api/v1/account/api-keys'),
    ]).catch(() => [null, null, null] as const);
    if (m) setMfa(m);
    if (s) setSessions(s.sessions);
    if (k) setKeys(k.keys);
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<void>) => {
    try { await fn(); } catch (e: any) { toast.error(e.message || 'Something went wrong.'); }
  };
  const noPassword = user?.passwordSet === false || false;
  const confirmLabel = noPassword ? 'Your account email (to confirm)' : 'Current password (to confirm)';

  return (
    <Page title="Security" subtitle="Two-factor authentication, password, sessions and API keys.">
      {user && !user.emailVerifiedAt && (
        <p className="rounded-lg border border-neutral-300 bg-neutral-100 p-3 text-xs">
          Your email is not verified yet. API keys and emailed codes need a verified email.{' '}
          <button className="font-semibold underline" onClick={() => run(async () => { await apiFetch('/api/v1/auth/resend-verification', { method: 'POST', body: '{}' }); toast.success('Verification email sent.'); })}>Resend</button>
        </p>
      )}

      <Card title="Two-factor authentication">
        <div className="space-y-4 text-sm">
          <div className="flex items-center justify-between">
            <span><b>Authenticator app</b> <span className="text-xs text-neutral-500">{mfa?.totp ? 'on' : 'off'}</span></span>
            {!mfa?.totp && !setup && <button className={btn} onClick={() => run(async () => setSetup(await apiFetch('/api/v1/account/mfa/totp', { method: 'POST', body: '{}' })))}>Set up</button>}
          </div>
          {setup && (
            <div className="space-y-2 rounded-xl border border-neutral-200 p-4">
              <p className="text-xs">Add this key to your authenticator app, then enter the 6-digit code.</p>
              <code className="block break-all rounded bg-neutral-100 p-2 text-xs" data-testid="totp-secret">{setup.secret}</code>
              <a className="text-xs underline" href={setup.uri}>Open otpauth link</a>
              <div className="flex gap-2">
                <input aria-label="Authenticator code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" className={field} inputMode="numeric" />
                <button className={btn} onClick={() => run(async () => { const r = await apiFetch<{ recoveryCodes: string[] }>('/api/v1/account/mfa/totp', { method: 'PUT', body: JSON.stringify({ code }) }); setCodes(r.recoveryCodes); setSetup(null); setCode(''); await load(); await refreshUser(); })}>Confirm</button>
              </div>
            </div>
          )}
          {codes && (
            <div className="space-y-2 rounded-xl border border-black p-4" role="status">
              <p className="text-xs font-semibold">Save these recovery codes now. Each works once and they are not shown again.</p>
              <pre className="text-xs" data-testid="recovery-codes">{codes.join('\n')}</pre>
              <button className={btnGhost} onClick={() => setCodes(null)}>I saved them</button>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span><b>Emailed codes</b> <span className="text-xs text-neutral-500">{mfa?.emailOtp ? 'on' : 'off'} (needs a verified email)</span></span>
            <button className={btnGhost} onClick={() => run(async () => { await apiFetch('/api/v1/account/mfa/email', { method: 'PUT', body: JSON.stringify({ enabled: !mfa?.emailOtp }) }); await load(); await refreshUser(); })}>{mfa?.emailOtp ? 'Turn off' : 'Turn on'}</button>
          </div>
          {mfa?.totp && (
            <div className="space-y-2 border-t border-neutral-100 pt-3">
              <p className="text-xs text-neutral-500">{mfa.recoveryRemaining} recovery codes left.</p>
              <input aria-label={confirmLabel} type={noPassword ? 'text' : 'password'} placeholder={confirmLabel} value={confirm} onChange={(e) => setConfirm(e.target.value)} className={field} />
              <div className="flex gap-2">
                <button className={btnGhost} onClick={() => run(async () => { const r = await apiFetch<{ recoveryCodes: string[] }>('/api/v1/account/mfa/recovery', { method: 'POST', body: JSON.stringify({ password: confirm }) }); setCodes(r.recoveryCodes); setConfirm(''); await load(); })}>New recovery codes</button>
                <button className={btnDanger} onClick={() => run(async () => { await apiFetch('/api/v1/account/mfa/totp', { method: 'DELETE', body: JSON.stringify({ password: confirm }) }); setConfirm(''); toast.success('Authenticator app turned off.'); await load(); await refreshUser(); })}>Turn off authenticator</button>
              </div>
            </div>
          )}
        </div>
      </Card>

      {!noPassword && (
        <Card title="Change password">
          <form className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); run(async () => { await apiFetch('/api/v1/account/password', { method: 'POST', body: JSON.stringify({ currentPassword: pw.current, newPassword: pw.next }) }); setPw({ current: '', next: '' }); toast.success('Password changed. Other devices were signed out.'); await load(); }); }}>
            <input required type="password" aria-label="Current password" placeholder="Current password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} className={field} />
            <input required type="password" minLength={8} aria-label="New password" placeholder="New password (8+ characters)" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} className={field} />
            <button className={btn}>Change</button>
          </form>
        </Card>
      )}

      <Card title="Sessions">
        <ul className="divide-y divide-neutral-100 text-sm">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0"><span className="block truncate">{s.userAgent || 'Unknown device'}{s.current && <b> (this device)</b>}</span><span className="text-xs text-neutral-400">{s.ip || 'unknown IP'} - last active {fmtDate(s.lastSeenAt)}</span></span>
              {!s.current && <button className="text-xs font-semibold underline" onClick={() => run(async () => { await apiFetch(`/api/v1/account/sessions/${s.id}`, { method: 'DELETE' }); await load(); })}>Revoke</button>}
            </li>
          ))}
          {sessions.length === 0 && <li className="py-2 text-neutral-500">No server-side sessions (this account signs in through an external provider).</li>}
        </ul>
        {sessions.length > 1 && <button className={btnGhost} onClick={() => run(async () => { await apiFetch('/api/v1/account/sessions/revoke-others', { method: 'POST', body: '{}' }); toast.success('Other sessions revoked.'); await load(); })}>Revoke all other sessions</button>}
      </Card>

      <Card title="API keys">
        <p className="text-xs text-neutral-500">Send a key as <code>Authorization: Bearer mk_...</code> to the notes, tasks, search and AI endpoints. Keys cannot manage the account.</p>
        {newKey && (
          <div className="rounded-xl border border-black p-3 text-xs space-y-1" role="status">
            <p className="font-semibold">Copy your new key now. It is not shown again.</p>
            <code className="block break-all" data-testid="new-api-key">{newKey}</code>
            <button className={btnGhost} onClick={() => setNewKey(null)}>Done</button>
          </div>
        )}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await apiFetch<{ key: { key: string } }>('/api/v1/account/api-keys', { method: 'POST', body: JSON.stringify({ name: keyName }) }); setNewKey(r.key.key); setKeyName(''); await load(); }); }}>
          <input required aria-label="Key name" placeholder="Key name" value={keyName} onChange={(e) => setKeyName(e.target.value)} className={field} maxLength={60} />
          <button className={btn}>Create key</button>
        </form>
        <ul className="divide-y divide-neutral-100 text-sm">
          {keys.map((k) => (
            <li key={k.id} className="flex items-center justify-between py-2"><span>{k.name} <code className="text-xs text-neutral-400">{k.prefix}...</code> <span className="text-xs text-neutral-400">{k.lastUsedAt ? `used ${fmtDate(k.lastUsedAt)}` : 'never used'}</span></span>
              <button className="text-xs font-semibold underline" onClick={() => run(async () => { await apiFetch(`/api/v1/account/api-keys/${k.id}`, { method: 'DELETE' }); await load(); })}>Revoke</button></li>
          ))}
          {keys.length === 0 && <li className="py-2 text-neutral-500">No API keys.</li>}
        </ul>
      </Card>
    </Page>
  );
}
