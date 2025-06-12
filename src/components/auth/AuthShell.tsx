import React from 'react';
import { Sparkles } from 'lucide-react';

export function AuthShell({ title, subtitle, children, footer }: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-neutral-200 p-8 shadow-sm space-y-6">
        <div className="text-center space-y-2">
          <div className="h-10 w-10 rounded-xl bg-black text-white flex items-center justify-center mx-auto shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900">{title}</h1>
          {subtitle && <p className="text-xs text-neutral-500">{subtitle}</p>}
        </div>
        {children}
        {footer && <div className="pt-4 border-t border-neutral-200 text-center text-xs text-neutral-500">{footer}</div>}
      </div>
    </div>
  );
}

export const inputCls =
  'w-full rounded-lg border border-neutral-300 py-2 px-3 text-xs text-neutral-900 focus:outline-none focus:ring-1 focus:ring-black';
export const labelCls = 'text-xs font-semibold uppercase tracking-wider text-neutral-600';
export const primaryBtn =
  'w-full rounded-lg bg-black py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-neutral-800 disabled:opacity-50 transition flex items-center justify-center gap-1.5';

export function ErrorBox({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="bg-neutral-100 border border-neutral-300 text-neutral-900 text-xs p-3 rounded-lg font-medium">
      {children}
    </div>
  );
}
