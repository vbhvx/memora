'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import { safeNext } from '@/lib/safe-next';
import { ArrowRight } from 'lucide-react';
import { AuthShell, ErrorBox, inputCls, labelCls, primaryBtn } from '@/components/auth/AuthShell';

const ERRORS: Record<string, string> = {
  oauth_unavailable: 'That sign-in provider is not available.',
  oauth_state: 'Sign-in could not be verified. Try again.',
  oauth_failed: 'Sign-in with that provider failed.',
  deactivated: 'This account is deactivated. Log in with your password to reactivate it.',
};

function LoginForm() {
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const { login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(ERRORS[params.get('error') || ''] || null);
  const [deactivated, setDeactivated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [providers, setProviders] = useState<string[]>([]);

  useEffect(() => {
    apiFetch<{ providers: string[] }>('/api/v1/auth/providers').then((d) => setProviders(d.providers)).catch(() => {});
  }, []);

  const submit = async (reactivate = false) => {
    setError(null);
    setLoading(true);
    try {
      const out = await login(email, password, reactivate);
      // Full navigation so the server layouts see the new cookie (onboarding gate, return page).
      window.location.assign(out.mfaRequired ? `/verify-otp?next=${encodeURIComponent(next)}` : next);
    } catch (err: any) {
      if (err.code === 'ACCOUNT_DEACTIVATED') setDeactivated(true);
      else setError(err.message || 'Invalid email or password.');
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Sign in to Memora"
      subtitle="Welcome back! Enter your credentials to access your notes."
      footer={
        <>
          Don&apos;t have an account?{' '}
          <Link href="/register" className="font-semibold text-black hover:underline">Create an account</Link>
        </>
      }
    >
      {error && <ErrorBox>{error}</ErrorBox>}
      {deactivated && (
        <div className="bg-neutral-100 border border-neutral-300 text-neutral-900 text-xs p-3 rounded-lg space-y-2">
          <p className="font-medium">This account is deactivated. Your data is kept.</p>
          <button type="button" disabled={loading} onClick={() => submit(true)} className="rounded-lg bg-black px-3 py-1.5 font-semibold text-white">
            Reactivate and log in
          </button>
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-4">
        <label className="block space-y-1">
          <span className={labelCls}>Email Address</span>
          <input type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
        </label>
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label htmlFor="password" className={labelCls}>Password</label>
            <Link href="/forgot-password" className="text-xs font-medium text-neutral-500 hover:text-black hover:underline">Forgot password?</Link>
          </div>
          <input id="password" type="password" required placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
        </div>
        <button type="submit" disabled={loading} className={primaryBtn}>
          <span>{loading ? 'Signing in...' : 'Sign In'}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </form>
      {providers.length > 0 && (
        <div className="grid gap-2">
          {providers.map((p) => (
            <a key={p} href={`/api/v1/auth/oauth/${p}/start?next=${encodeURIComponent(next)}`} className="rounded-lg border border-neutral-300 py-2 text-center text-xs font-semibold text-neutral-800 hover:bg-neutral-50">
              Continue with {p === 'google' ? 'Google' : 'GitHub'}
            </a>
          ))}
        </div>
      )}
    </AuthShell>
  );
}

export default function LoginPage() {
  return <Suspense fallback={null}><LoginForm /></Suspense>;
}
