'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Page, Card, field, btn, btnGhost, fmtDate } from '@/components/ui/Page';
import { useToast } from '@/components/ui/Toast';
import { apiFetch } from '@/lib/api-client';

interface Thread { id: string; subject: string; status: 'open' | 'closed'; updatedAt: string }
interface Msg { id: string; author: 'user' | 'support'; body: string; createdAt: string }

function Inbox() {
  const toast = useToast();
  const initial = useSearchParams().get('thread');
  const [threads, setThreads] = useState<Thread[]>([]);
  const [active, setActive] = useState<string | null>(initial);
  const [detail, setDetail] = useState<{ thread: Thread; messages: Msg[] } | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [reply, setReply] = useState('');

  const loadList = () => apiFetch<{ threads: Thread[] }>('/api/v1/support/threads').then((d) => setThreads(d.threads)).catch(() => {});
  const loadDetail = (id: string) => apiFetch<{ thread: Thread; messages: Msg[] }>(`/api/v1/support/threads/${id}`).then(setDetail).catch(() => setDetail(null));
  useEffect(() => { loadList(); }, []);
  useEffect(() => { if (active) loadDetail(active); else setDetail(null); }, [active]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const d = await apiFetch<{ thread: Thread }>('/api/v1/support/threads', { method: 'POST', body: JSON.stringify({ subject, body }) });
      setSubject(''); setBody('');
      await loadList();
      setActive(d.thread.id);
    } catch (err: any) { toast.error(err.message); }
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active) return;
    try {
      await apiFetch(`/api/v1/support/threads/${active}`, { method: 'POST', body: JSON.stringify({ body: reply }) });
      setReply('');
      loadDetail(active); loadList();
    } catch (err: any) { toast.error(err.message); }
  };
  const setStatus = async (status: 'open' | 'closed') => {
    if (!active) return;
    await apiFetch(`/api/v1/support/threads/${active}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    loadDetail(active); loadList();
  };

  return (
    <Page title="Messages" subtitle="Your support conversations.">
      <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
        <div className="space-y-2">
          <button onClick={() => setActive(null)} className={btnGhost}>New conversation</button>
          <ul className="space-y-1">
            {threads.map((t) => (
              <li key={t.id}>
                <button onClick={() => setActive(t.id)} className={`w-full rounded-lg border px-3 py-2 text-left text-xs ${active === t.id ? 'border-black bg-white' : 'border-neutral-200 bg-white'}`}>
                  <span className="block font-semibold text-neutral-900 truncate">{t.subject}</span>
                  <span className="text-neutral-400">{t.status} - {fmtDate(t.updatedAt)}</span>
                </button>
              </li>
            ))}
            {threads.length === 0 && <li className="text-xs text-neutral-500">No conversations yet.</li>}
          </ul>
        </div>
        {active && detail ? (
          <Card title={detail.thread.subject}>
            <ul className="space-y-2">
              {detail.messages.map((m) => (
                <li key={m.id} className={`rounded-xl p-3 text-sm ${m.author === 'user' ? 'bg-neutral-100' : 'border border-neutral-200'}`}>
                  <p className="text-[10px] font-semibold uppercase text-neutral-400">{m.author === 'user' ? 'You' : 'Memora support'} - {fmtDate(m.createdAt)}</p>
                  <p className="whitespace-pre-wrap">{m.body}</p>
                </li>
              ))}
            </ul>
            {detail.thread.status === 'open' ? (
              <form onSubmit={send} className="space-y-2">
                <textarea required value={reply} onChange={(e) => setReply(e.target.value)} rows={3} placeholder="Write a reply" className={field} />
                <div className="flex gap-2"><button className={btn}>Send reply</button><button type="button" onClick={() => setStatus('closed')} className={btnGhost}>Close</button></div>
              </form>
            ) : (
              <button onClick={() => setStatus('open')} className={btnGhost}>Reopen</button>
            )}
          </Card>
        ) : (
          <Card title="New conversation">
            <form onSubmit={create} className="space-y-3">
              <input required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" maxLength={120} className={field} />
              <textarea required value={body} onChange={(e) => setBody(e.target.value)} rows={5} placeholder="How can we help?" className={field} />
              <button className={btn}>Send</button>
            </form>
          </Card>
        )}
      </div>
    </Page>
  );
}

export default function MessagesPage() {
  return <Suspense fallback={null}><Inbox /></Suspense>;
}
