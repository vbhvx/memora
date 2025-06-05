'use client';

import React, { useEffect, useState } from 'react';
import { Page, Card, field, btn, btnGhost, fmtDate } from '@/components/ui/Page';
import { useToast } from '@/components/ui/Toast';
import { apiFetch } from '@/lib/api-client';
import { LIMIT_LABEL, LimitKey, PLANS, PLAN_ORDER, PlanKey, formatPrice } from '@/lib/plans';

interface Billing {
  plan: PlanKey;
  subscription: { cancelAtPeriodEnd: boolean; currentPeriodEnd: string };
  cards: Array<{ id: string; brand: string; last4: string; expMonth: number; expYear: number; isDefault: boolean }>;
  invoices: Array<{ id: string; number: string; plan: string; amountCents: number; description: string; issuedAt: string }>;
  usage: Record<LimitKey, number>;
}

export default function BillingPage() {
  const toast = useToast();
  const [b, setB] = useState<Billing | null>(null);
  const [card, setCard] = useState({ number: '', month: '12', year: String(new Date().getFullYear() + 3) });

  const load = () => apiFetch<Billing>('/api/v1/billing').then(setB).catch((e) => toast.error(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast.success(ok); await load(); } catch (e: any) { toast.error(e.message); }
  };
  const post = (url: string, body: object = {}) => apiFetch(url, { method: 'POST', body: JSON.stringify(body) });

  if (!b) return <Page title="Billing"><p className="text-sm text-neutral-500">Loading...</p></Page>;

  return (
    <Page title="Billing and subscription" subtitle="Billing is simulated: no card is charged and no money moves.">
      <Card title="Current plan">
        <p className="text-sm">You are on <b data-testid="current-plan">{PLANS[b.plan].name}</b>
          {b.plan !== 'free' && <> - renews {fmtDate(b.subscription.currentPeriodEnd)}</>}.
          {b.subscription.cancelAtPeriodEnd && <> It is set to end then and fall back to Free.</>}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          {(Object.keys(LIMIT_LABEL) as LimitKey[]).map((k) => {
            const max = PLANS[b.plan].limits[k];
            return (
              <div key={k}>
                <div className="flex justify-between"><span>{LIMIT_LABEL[k]}</span><b>{b.usage[k]} / {max ?? 'unlimited'}</b></div>
                <div className="h-1.5 rounded bg-neutral-200 mt-1"><div className="h-1.5 rounded bg-black" style={{ width: `${max ? Math.min(100, (b.usage[k] / max) * 100) : 4}%` }} /></div>
              </div>
            );
          })}
        </div>
        {b.plan !== 'free' && (
          b.subscription.cancelAtPeriodEnd
            ? <button className={btnGhost} onClick={() => act(() => post('/api/v1/billing/resume'), 'Subscription resumed.')}>Resume subscription</button>
            : <button className={btnGhost} onClick={() => act(() => post('/api/v1/billing/cancel'), 'Subscription will end at period end.')}>Cancel at period end</button>
        )}
      </Card>

      <div className="grid gap-3 md:grid-cols-3">
        {PLAN_ORDER.map((k) => {
          const p = PLANS[k];
          const current = k === b.plan;
          const down = PLAN_ORDER.indexOf(k) < PLAN_ORDER.indexOf(b.plan);
          return (
            <div key={k} className={`rounded-2xl border bg-white p-5 space-y-3 ${current ? 'border-black' : 'border-neutral-200'}`}>
              <h3 className="text-sm font-bold text-neutral-900">{p.name} <span className="font-normal text-neutral-500">{formatPrice(p.priceCents)}/mo</span></h3>
              <ul className="text-xs text-neutral-600 space-y-1">{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
              <button disabled={current} className={current ? btnGhost : btn}
                onClick={() => act(() => post('/api/v1/billing/plan', { plan: k }), `Plan changed to ${p.name}.`)}>
                {current ? 'Current plan' : down ? 'Downgrade' : 'Upgrade'}
              </button>
            </div>
          );
        })}
      </div>

      <Card title="Payment cards (simulated)">
        <ul className="divide-y divide-neutral-100 text-sm">
          {b.cards.map((c) => (
            <li key={c.id} className="flex items-center justify-between py-2">
              <span>{c.brand} ending {c.last4} <span className="text-xs text-neutral-400">exp {c.expMonth}/{c.expYear}{c.isDefault ? ' - default' : ''}</span></span>
              <span className="flex gap-3 text-xs font-semibold">
                {!c.isDefault && <button onClick={() => act(() => apiFetch(`/api/v1/billing/cards/${c.id}`, { method: 'PATCH', body: '{}' }), 'Default card updated.')} className="underline">Make default</button>}
                <button onClick={() => act(() => apiFetch(`/api/v1/billing/cards/${c.id}`, { method: 'DELETE' }), 'Card removed.')} className="underline">Remove</button>
              </span>
            </li>
          ))}
          {b.cards.length === 0 && <li className="py-2 text-neutral-500">No cards. Add one to choose a paid plan. Try 4242 4242 4242 4242.</li>}
        </ul>
        <form className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]" onSubmit={(e) => {
          e.preventDefault();
          act(() => post('/api/v1/billing/cards', { number: card.number, expMonth: Number(card.month), expYear: Number(card.year) }), 'Card added.').then(() => setCard({ ...card, number: '' }));
        }}>
          <input required aria-label="Card number" placeholder="Card number" value={card.number} onChange={(e) => setCard({ ...card, number: e.target.value })} className={field} inputMode="numeric" autoComplete="off" />
          <input required aria-label="Expiry month" placeholder="MM" value={card.month} onChange={(e) => setCard({ ...card, month: e.target.value })} className={field} />
          <input required aria-label="Expiry year" placeholder="YYYY" value={card.year} onChange={(e) => setCard({ ...card, year: e.target.value })} className={field} />
          <button className={btn}>Add card</button>
        </form>
      </Card>

      <Card title="Invoices (simulated)">
        {b.invoices.length === 0 ? <p className="text-sm text-neutral-500">No invoices yet.</p> : (
          <ul className="divide-y divide-neutral-100 text-sm">
            {b.invoices.map((i) => (
              <li key={i.id} className="flex justify-between gap-3 py-2"><span>{i.number} - {i.description}</span><span className="shrink-0">{formatPrice(i.amountCents)} - {fmtDate(i.issuedAt)}</span></li>
            ))}
          </ul>
        )}
      </Card>
    </Page>
  );
}
