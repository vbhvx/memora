'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api-client';
import { AuthShell, ErrorBox, inputCls, labelCls, primaryBtn } from '@/components/auth/AuthShell';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await apiFetch('/api/v1/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
      setDone(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email and we will send a reset link."
      footer={<Link href="/login" className="font-semibold text-black hover:underline">Back to sign in</Link>}
    >
      {done ? (
        <p className="text-sm text-neutral-700" role="status">
          If that address has an account, a reset link is on its way. It works once and expires in an hour.
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {error && <ErrorBox>{error}</ErrorBox>}
          <label className="block space-y-1">
            <span className={labelCls}>Email Address</span>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
          </label>
          <button type="submit" disabled={loading} className={primaryBtn}>{loading ? 'Sending...' : 'Send reset link'}</button>
        </form>
      )}
    </AuthShell>
  );
}
