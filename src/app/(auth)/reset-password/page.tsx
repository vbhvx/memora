'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';
import { AuthShell, ErrorBox, inputCls, labelCls, primaryBtn } from '@/components/auth/AuthShell';

function ResetForm() {
  const token = useSearchParams().get('token') || '';
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await apiFetch('/api/v1/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) });
      setDone(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="You will be signed out everywhere and asked to log in again."
      footer={<Link href="/login" className="font-semibold text-black hover:underline">Back to sign in</Link>}
    >
      {done ? (
        <div className="space-y-3 text-sm text-neutral-700" role="status">
          <p>Your password was changed. Every device was signed out.</p>
          <Link href="/login" className={primaryBtn}>Log in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {!token && <ErrorBox>This link is missing its token. Request a new one.</ErrorBox>}
          {error && <ErrorBox>{error}</ErrorBox>}
          <label className="block space-y-1">
            <span className={labelCls}>New password</span>
            <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
          </label>
          <button type="submit" disabled={loading || !token} className={primaryBtn}>{loading ? 'Saving...' : 'Set new password'}</button>
        </form>
      )}
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return <Suspense fallback={null}><ResetForm /></Suspense>;
}
