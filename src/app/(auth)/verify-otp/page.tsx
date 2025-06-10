'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';
import { safeNext } from '@/lib/safe-next';
import { AuthShell, ErrorBox, inputCls, labelCls, primaryBtn } from '@/components/auth/AuthShell';

const METHODS = [
  { id: 'totp', label: 'Authenticator app', hint: '6-digit code' },
  { id: 'email', label: 'Emailed code', hint: '6-digit code' },
  { id: 'recovery', label: 'Recovery code', hint: 'xxxxx-xxxxx' },
] as const;

function OtpForm() {
  const next = safeNext(useSearchParams().get('next'));
  const [method, setMethod] = useState<(typeof METHODS)[number]['id']>('totp');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await apiFetch('/api/v1/auth/mfa/verify', { method: 'POST', body: JSON.stringify({ method, code }) });
      window.location.assign(next);
    } catch (err: any) {
      setError(err.message);
      setLoading(false);
    }
  };

  const sendEmail = async () => {
    setError(null);
    setInfo(null);
    try {
      await apiFetch('/api/v1/auth/mfa/send-code', { method: 'POST', body: '{}' });
      setInfo('Code sent. Check your email.');
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <AuthShell
      title="Two-step verification"
      subtitle="Enter a code to finish signing in."
      footer={<Link href="/login" className="font-semibold text-black hover:underline">Start over</Link>}
    >
      <div className="grid grid-cols-3 gap-1" role="tablist">
        {METHODS.map((m) => (
          <button key={m.id} type="button" role="tab" aria-selected={method === m.id} onClick={() => { setMethod(m.id); setCode(''); setError(null); }}
            className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${method === m.id ? 'border-black bg-neutral-50' : 'border-neutral-200 text-neutral-500'}`}>
            {m.label}
          </button>
        ))}
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      {info && <p className="text-xs text-neutral-600" role="status">{info}</p>}
      <form onSubmit={submit} className="space-y-4">
        <label className="block space-y-1">
          <span className={labelCls}>Code</span>
          <input autoFocus required value={code} onChange={(e) => setCode(e.target.value)} placeholder={METHODS.find((m) => m.id === method)!.hint} className={inputCls} autoComplete="one-time-code" />
        </label>
        {method === 'email' && (
          <button type="button" onClick={sendEmail} className="text-xs font-semibold underline">Email me a code</button>
        )}
        <button type="submit" disabled={loading} className={primaryBtn}>{loading ? 'Checking...' : 'Verify'}</button>
      </form>
    </AuthShell>
  );
}

export default function VerifyOtpPage() {
  return <Suspense fallback={null}><OtpForm /></Suspense>;
}
