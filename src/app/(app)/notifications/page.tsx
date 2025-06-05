'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Page, btnGhost, fmtDate } from '@/components/ui/Page';
import { apiFetch } from '@/lib/api-client';

interface N { id: string; title: string; body: string; href: string | null; readAt: string | null; createdAt: string }

export default function NotificationsPage() {
  const [items, setItems] = useState<N[] | null>(null);
  const load = () => apiFetch<{ notifications: N[] }>('/api/v1/notifications').then((d) => setItems(d.notifications)).catch(() => setItems([]));
  useEffect(() => { load(); }, []);

  const markAll = async () => {
    await apiFetch('/api/v1/notifications', { method: 'POST', body: '{}' });
    load();
  };
  const markOne = async (id: string) => {
    await apiFetch('/api/v1/notifications', { method: 'POST', body: JSON.stringify({ id }) });
    load();
  };

  return (
    <Page title="Notifications" subtitle="Account and workspace alerts.">
      <div><button onClick={markAll} className={btnGhost} disabled={!items?.some((n) => !n.readAt)}>Mark all read</button></div>
      {items === null ? <p className="text-sm text-neutral-500">Loading...</p> : items.length === 0 ? (
        <p className="text-sm text-neutral-500">Nothing here yet.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((n) => (
            <li key={n.id} className={`rounded-xl border p-4 text-sm ${n.readAt ? 'border-neutral-200 bg-white' : 'border-black bg-white'}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-neutral-900">{n.title}</p>
                  <p className="text-xs text-neutral-600">{n.body}</p>
                  <p className="text-[10px] text-neutral-400 mt-1">{fmtDate(n.createdAt)}</p>
                </div>
                <div className="flex shrink-0 gap-3 text-xs font-semibold">
                  {n.href && <Link href={n.href} className="underline">Open</Link>}
                  {!n.readAt && <button onClick={() => markOne(n.id)} className="underline">Mark read</button>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
