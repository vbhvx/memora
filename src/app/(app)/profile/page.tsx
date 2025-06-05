'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Page, Card, fmtDate } from '@/components/ui/Page';
import { apiFetch } from '@/lib/api-client';

interface Ev { id: string; label: string; detail: string | null; createdAt: string }

export default function ProfilePage() {
  const { user } = useAuth();
  const [events, setEvents] = useState<Ev[]>([]);
  useEffect(() => { apiFetch<{ events: Ev[] }>('/api/v1/account/activity').then((d) => setEvents(d.events)).catch(() => {}); }, []);
  if (!user) return null;
  const p = user.preferences ?? {};
  const rows: Array<[string, React.ReactNode]> = [
    ['Name', user.name], ['Email', <span key="e">{user.email} {user.emailVerifiedAt ? <span className="text-xs text-neutral-400">(verified)</span> : <Link href="/security" className="text-xs underline">not verified</Link>}</span>],
    ['Organization', p.organization || '-'], ['Role', p.roleTitle || '-'], ['Workspace', p.workspaceName || '-'], ['Plan', <span key="p" className="capitalize">{user.plan ?? 'free'}</span>],
    ['Member since', user.createdAt ? fmtDate(user.createdAt) : '-'],
  ];
  return (
    <Page title="Profile" subtitle="Your personal details, sign-in methods and recent activity.">
      <Card title="Details">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {rows.map(([k, v]) => (<div key={k}><dt className="text-xs text-neutral-400">{k}</dt><dd className="font-semibold text-neutral-900">{v}</dd></div>))}
        </dl>
        <Link href="/settings" className="text-xs font-semibold underline">Edit in Settings</Link>
      </Card>
      <Card title="Connected accounts">
        <ul className="text-sm space-y-1">
          <li>{user.passwordSet === false ? 'Signed in through an external provider (no Memora password).' : 'Memora email and password'}</li>
          <li>{user.totpEnabled ? 'Authenticator app on' : 'Authenticator app off'}; {user.emailOtpEnabled ? 'emailed codes on' : 'emailed codes off'}</li>
        </ul>
      </Card>
      <Card title="Activity history">
        {events.length === 0 ? <p className="text-sm text-neutral-500">No activity yet.</p> : (
          <ul className="divide-y divide-neutral-100 text-sm">
            {events.map((e) => (
              <li key={e.id} className="flex justify-between gap-3 py-2"><span>{e.label}{e.detail ? <span className="text-neutral-400"> - {e.detail}</span> : null}</span><span className="text-xs text-neutral-400 shrink-0">{fmtDate(e.createdAt)}</span></li>
            ))}
          </ul>
        )}
      </Card>
    </Page>
  );
}
