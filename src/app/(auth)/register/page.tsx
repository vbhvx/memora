'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { ArrowRight } from 'lucide-react';
import { AuthShell, ErrorBox, inputCls, labelCls, primaryBtn } from '@/components/auth/AuthShell';
import { PLANS, formatPrice, isPlanKey } from '@/lib/plans';

function RegisterForm() {
  const { register } = useAuth();
  const planParam = useSearchParams().get('plan');
  const plan = isPlanKey(planParam) ? planParam : null;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await register(email, password, name, plan ?? undefined);
      window.location.assign('/');
    } catch (err: any) {
      setError(err.details?.[0]?.message || err.message || 'Could not create your account.');
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Create your Memora account"
      subtitle="Capture notes, let AI suggest the actions, approve what matters."
      footer={
        <>
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-black hover:underline">Sign in</Link>
        </>
      }
    >
      {plan && (
        <div className="bg-neutral-100 border border-neutral-300 text-neutral-900 text-xs p-3 rounded-lg" data-testid="plan-banner">
          You chose the <b>{PLANS[plan].name}</b> plan ({formatPrice(PLANS[plan].priceCents)}/month
          {plan !== 'free' ? ', simulated: no card is charged' : ''}). You can change it any time in Billing.
        </div>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      <form onSubmit={submit} className="space-y-4">
        <label className="block space-y-1">
          <span className={labelCls}>Name (optional)</span>
          <input type="text" placeholder="Ada Lovelace" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} className={inputCls} />
        </label>
        <label className="block space-y-1">
          <span className={labelCls}>Work email</span>
          <input type="email" required placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
        </label>
        <label className="block space-y-1">
          <span className={labelCls}>Password</span>
          <input type="password" required minLength={8} placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
        </label>
        <button type="submit" disabled={loading} className={primaryBtn}>
          <span>{loading ? 'Creating account...' : 'Create account'}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </form>
    </AuthShell>
  );
}

export default function RegisterPage() {
  return <Suspense fallback={null}><RegisterForm /></Suspense>;
}
