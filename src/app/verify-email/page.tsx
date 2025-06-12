'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';

function Verify() {
  const token = useSearchParams().get('token') || '';
  const [state, setState] = useState<'working' | 'ok' | 'bad'>('working');
  const [message, setMessage] = useState('');

  const started = useRef(false);

  useEffect(() => {
    // The link works once: never send it twice (React strict mode runs effects twice in development).
    if (started.current) return;
    started.current = true;
    if (!token) {
      setState('bad');
      setMessage('This link is missing its token.');
      return;
    }
    apiFetch('/api/v1/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) })
      .then(() => setState('ok'))
      .catch((e) => {
        setState('bad');
        setMessage(e.message || 'This link is invalid or has expired.');
      });
  }, [token]);

  return (
    <div className="w-full max-w-md bg-white rounded-2xl border border-neutral-200 p-8 shadow-sm space-y-4 text-center">
      <div className="h-10 w-10 rounded-xl bg-black text-white flex items-center justify-center mx-auto"><Sparkles className="h-5 w-5" /></div>
      <h1 className="text-2xl font-bold tracking-tight text-neutral-900">
        {state === 'working' ? 'Verifying...' : state === 'ok' ? 'Email verified' : 'Link not valid'}
      </h1>
      <p className="text-sm text-neutral-500">
        {state === 'ok' ? 'You can now create API keys and use emailed codes.' : state === 'bad' ? message : 'One moment.'}
      </p>
      {state !== 'working' && (
        <Link href="/" className="inline-block rounded-lg bg-black px-5 py-2.5 text-xs font-semibold text-white">
          Continue to Memora
        </Link>
      )}
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
      <Suspense fallback={null}><Verify /></Suspense>
    </div>
  );
}
