'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Page, Card, field, btn } from '@/components/ui/Page';
import { useToast } from '@/components/ui/Toast';
import { apiFetch } from '@/lib/api-client';
import { searchArticles } from '@/lib/help-articles';

export default function HelpPage() {
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const articles = useMemo(() => searchArticles(q), [q]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const d = await apiFetch<{ thread: { id: string } }>('/api/v1/support/threads', { method: 'POST', body: JSON.stringify({ subject, body }) });
      toast.success('Request sent. It is in your Messages.');
      router.push(`/messages?thread=${d.thread.id}`);
    } catch (err: any) { toast.error(err.message); }
  };

  return (
    <Page title="Help and support" subtitle="Search the help articles or open a support request.">
      <input aria-label="Search help" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search help articles" className={field} />
      <div className="space-y-2">
        {articles.map((a) => (
          <div key={a.id} className="rounded-xl border border-neutral-200 bg-white">
            <button onClick={() => setOpen(open === a.id ? null : a.id)} aria-expanded={open === a.id} className="w-full px-4 py-3 text-left text-sm font-semibold text-neutral-900">{a.title}</button>
            {open === a.id && <p className="px-4 pb-4 text-sm text-neutral-600">{a.body}</p>}
          </div>
        ))}
        {articles.length === 0 && <p className="text-sm text-neutral-500">No article matches. Send us a request below.</p>}
      </div>
      <Card title="Contact support">
        <form onSubmit={submit} className="space-y-3">
          <input required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" maxLength={120} className={field} />
          <textarea required value={body} onChange={(e) => setBody(e.target.value)} rows={4} placeholder="What happened?" className={field} />
          <button className={btn}>Send request</button>
        </form>
      </Card>
    </Page>
  );
}
