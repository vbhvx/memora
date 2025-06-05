'use client';

import React, { useEffect, useState } from 'react';
import { Page, Card } from '@/components/ui/Page';
import { apiFetch } from '@/lib/api-client';

interface Data {
  days: number;
  totals: { notesCreated: number; aiRuns: number; tasksDone: number; aiFailures: number; wordsEdited: number };
  byOperation: Array<{ operation: string; status: string; count: number }>;
  series: Array<{ date: string; notesCreated: number; aiRuns: number; tasksDone: number }>;
}

const OPS: Record<string, string> = { generate_title: 'Title suggestions', summarize: 'Summaries', extract_actions: 'Action extraction' };

function Bars({ data, k, label }: { data: Data['series']; k: 'notesCreated' | 'aiRuns' | 'tasksDone'; label: string }) {
  const max = Math.max(1, ...data.map((d) => d[k]));
  return (
    <div>
      <p className="text-xs font-semibold text-neutral-600 mb-2">{label}</p>
      <div className="flex h-24 items-end gap-px" role="img" aria-label={`${label} per day`}>
        {data.map((d) => (
          <div key={d.date} title={`${d.date}: ${d[k]}`} className="flex-1 bg-neutral-900/80 rounded-t-sm" style={{ height: `${(d[k] / max) * 100}%`, minHeight: d[k] ? 3 : 1, opacity: d[k] ? 1 : 0.15 }} />
        ))}
      </div>
    </div>
  );
}

export default function AnalyticsPage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    apiFetch<Data>(`/api/v1/analytics?days=${days}`).then(setData).catch((e) => setError(e.message));
  }, [days]);

  return (
    <Page title="Analytics" subtitle="Your writing and AI activity.">
      <div className="flex gap-2" role="group" aria-label="Range">
        {[7, 14, 30, 90].map((d) => (
          <button key={d} onClick={() => setDays(d)} aria-pressed={days === d}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${days === d ? 'border-black bg-black text-white' : 'border-neutral-300 bg-white text-neutral-700'}`}>{d} days</button>
        ))}
      </div>
      {error && <p className="text-sm">{error}</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[['Notes created', data.totals.notesCreated], ['AI runs', data.totals.aiRuns], ['Tasks done', data.totals.tasksDone], ['AI failures', data.totals.aiFailures]].map(([l, v]) => (
              <div key={l as string} className="rounded-2xl border border-neutral-200 bg-white p-4">
                <p className="text-2xl font-bold text-neutral-900">{v}</p>
                <p className="text-xs text-neutral-500">{l}</p>
              </div>
            ))}
          </div>
          <Card title="Daily activity">
            <div className="grid gap-6 sm:grid-cols-3">
              <Bars data={data.series} k="notesCreated" label="Notes created" />
              <Bars data={data.series} k="aiRuns" label="AI runs" />
              <Bars data={data.series} k="tasksDone" label="Tasks completed" />
            </div>
          </Card>
          <Card title="AI runs by action">
            {data.byOperation.length === 0 ? <p className="text-sm text-neutral-500">No AI runs in this range.</p> : (
              <ul className="divide-y divide-neutral-100 text-sm">
                {data.byOperation.map((o) => (
                  <li key={o.operation + o.status} className="flex justify-between py-2">
                    <span>{OPS[o.operation] ?? o.operation} <span className="text-xs text-neutral-400">({o.status})</span></span><b>{o.count}</b>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </Page>
  );
}
