'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileText } from 'lucide-react';
import { Page, btn } from '@/components/ui/Page';
import { useToast } from '@/components/ui/Toast';
import { apiFetch } from '@/lib/api-client';
import { TEMPLATES, templateBody } from '@/lib/templates';

export default function TemplatesPage() {
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const list = TEMPLATES.filter((t) => `${t.name} ${t.blurb} ${t.category}`.toLowerCase().includes(q.toLowerCase()));

  const use = async (id: string) => {
    const t = TEMPLATES.find((x) => x.id === id)!;
    setBusy(id);
    try {
      const res = await apiFetch<{ note: { id: string } }>('/api/v1/notes', { method: 'POST', body: JSON.stringify(templateBody(t)) });
      router.push(`/notes/${res.note.id}`);
    } catch (err: any) {
      toast.error(err.message || 'Could not create the note.');
      setBusy(null);
    }
  };

  return (
    <Page title="Templates" subtitle="Start a note from a template, then let AI summarise it or pull out the actions.">
      <input aria-label="Search templates" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search templates"
        className="w-full max-w-sm rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
      <div className="grid gap-3 sm:grid-cols-2">
        {list.map((t) => (
          <div key={t.id} className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-3">
            <div className="flex items-start gap-3">
              <FileText className="h-5 w-5 text-neutral-400 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">{t.name}</h3>
                <p className="text-xs text-neutral-500">{t.blurb}</p>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">{t.category}</span>
              </div>
            </div>
            <button onClick={() => use(t.id)} disabled={busy === t.id} className={btn}>New note from template</button>
          </div>
        ))}
        {list.length === 0 && <p className="text-sm text-neutral-500">No templates match.</p>}
      </div>
    </Page>
  );
}
