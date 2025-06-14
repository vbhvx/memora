'use client';

import React from 'react';
import { AppShell } from '@/components/layout/AppShell';

/** Standard frame for the account and section pages: app shell, centred column, title. */
export function Page({ title, subtitle, children, wide }: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <AppShell>
      <div className={`${wide ? 'max-w-6xl' : 'max-w-4xl'} mx-auto px-4 py-8 sm:px-6 space-y-6`}>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
        </div>
        {children}
      </div>
    </AppShell>
  );
}

export function Card({ title, icon, children, id }: { title: string; icon?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="bg-white rounded-2xl border border-neutral-200 p-6 shadow-xs space-y-4">
      <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500 flex items-center gap-2">
        {icon}
        <span>{title}</span>
      </h2>
      {children}
    </section>
  );
}

export const field = 'w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:outline-none focus:ring-1 focus:ring-black';
export const btn = 'rounded-lg bg-black px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-40 transition';
export const btnGhost = 'rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 transition';
export const btnDanger = 'rounded-lg border border-black bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-neutral-100 disabled:opacity-40 transition';

export const fmtDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
