'use client';

import React, { useEffect, useState } from 'react';
import { Sparkles, ArrowRight, ArrowLeft, Check, Circle } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/ui/Toast';
import { apiFetch } from '@/lib/api-client';

const USE_CASES = [
  { id: 'meetings', label: 'Meeting notes', hint: 'Capture decisions and action items' },
  { id: 'study', label: 'Study and research', hint: 'Summaries you can search later' },
  { id: 'work', label: 'Work projects', hint: 'Plans, specs and checklists' },
  { id: 'personal', label: 'Personal life', hint: 'Lists, journals and reminders' },
  { id: 'ideas', label: 'Ideas', hint: 'Quick capture before they fade' },
] as const;

const STEPS = ['Profile', 'Preferences', 'Workspace', 'Launch checklist'];
const field = 'w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-sm outline-none focus:border-black';

function Toggle({ on, onClick, label, hint }: { on: boolean; onClick: () => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick}
      className="flex w-full items-center justify-between rounded-xl border border-neutral-200 px-4 py-3 text-left">
      <span>
        <span className="block text-sm font-semibold text-neutral-900">{label}</span>
        {hint && <span className="block text-xs text-neutral-500">{hint}</span>}
      </span>
      <span className={`h-6 w-11 rounded-full p-0.5 transition ${on ? 'bg-black' : 'bg-neutral-300'}`}>
        <span className={`block h-5 w-5 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

interface CheckItem { id: string; label: string; href: string; done: boolean }

export default function OnboardingPage() {
  const toast = useToast();
  const { user, isLoading, updateProfile } = useAuth();

  const [step, setStep] = useState(0);
  const [ready, setReady] = useState(false);
  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [useCases, setUseCases] = useState<string[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark' | 'system'>('light');
  const [aiSummaries, setAiSummaries] = useState(true);
  const [notif, setNotif] = useState({ sharing: true, tasks: true, product: false });
  const [workspaceName, setWorkspaceName] = useState('');
  const [firstNotebook, setFirstNotebook] = useState('My notes');
  const [defaultView, setDefaultView] = useState<'cards' | 'list'>('cards');
  const [timezone, setTimezone] = useState('UTC');
  const [checklist, setChecklist] = useState<CheckItem[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isLoading || !user || ready) return;
    const p = user.preferences ?? {};
    setName(user.name);
    setOrganization(p.organization ?? '');
    setRoleTitle(p.roleTitle ?? '');
    setUseCases(p.useCases ?? []);
    setTheme(p.theme ?? 'light');
    setAiSummaries(p.aiSummaries ?? true);
    setNotif({ sharing: true, tasks: true, product: false, ...(p.notifications ?? {}) });
    setWorkspaceName(p.workspaceName ?? `${user.name.split(' ')[0]}'s workspace`);
    setDefaultView(p.defaultView ?? 'cards');
    setTimezone(p.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC');
    // Resume where the server says we stopped; the checklist step is always reachable from step 3.
    setStep(Math.min(user.onboardingStep ?? 0, 3));
    setReady(true);
  }, [user, isLoading, ready]);

  useEffect(() => {
    if (step === 3) {
      apiFetch<{ checklist: CheckItem[] }>('/api/v1/account/overview').then((d) => setChecklist(d.checklist)).catch(() => {});
    }
  }, [step]);

  if (isLoading || !user || !ready) {
    return <div className="flex h-screen items-center justify-center text-slate-400">Loading...</div>;
  }

  const toggleUse = (id: string) =>
    setUseCases((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  // Each step is saved on the server before moving on, so a reload or another device resumes in place.
  const saveAndNext = async () => {
    setSaving(true);
    try {
      if (step === 0) {
        await updateProfile({ name: name.trim() || user.name, onboardingStep: 1, preferences: { organization: organization.trim(), roleTitle: roleTitle.trim() } });
      } else if (step === 1) {
        await updateProfile({ onboardingStep: 2, preferences: { useCases: useCases as any, theme, aiSummaries, notifications: notif } });
      } else if (step === 2) {
        await updateProfile({
          onboardingStep: 3,
          ...(firstNotebook.trim() ? { firstNotebook: firstNotebook.trim() } : {}),
          preferences: { workspaceName: workspaceName.trim(), defaultView, timezone },
        });
      }
      setStep(step + 1);
    } catch (err: any) {
      toast.error(err.message || 'Could not save this step.');
    } finally {
      setSaving(false);
    }
  };

  const finish = async () => {
    setSaving(true);
    try {
      await updateProfile({ onboarded: true });
      toast.success('Your workspace is ready.');
      window.location.assign('/');
    } catch (err: any) {
      toast.error(err.message || 'Could not finish setup.');
      setSaving(false);
    }
  };

  const resend = async () => {
    try {
      await apiFetch('/api/v1/auth/resend-verification', { method: 'POST', body: '{}' });
      toast.success('Verification email sent. In development it is in /dev/mail.');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const canContinue = step === 0 ? !!name.trim() : step === 2 ? !!workspaceName.trim() : true;

  return (
    <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg space-y-6">
        <ol className="flex items-center justify-center gap-2" aria-label="Setup progress">
          {STEPS.map((label, i) => (
            <li key={label} className="flex items-center gap-2 text-xs font-semibold">
              <span className={`flex h-6 w-6 items-center justify-center rounded-full border ${i < step ? 'border-black bg-black text-white' : i === step ? 'border-black text-black' : 'border-neutral-300 text-neutral-400'}`}>
                {i < step ? <Check className="h-3 w-3" /> : i + 1}
              </span>
              <span className={`hidden sm:inline ${i === step ? 'text-neutral-900' : 'text-neutral-400'}`}>{label}</span>
              {i < STEPS.length - 1 && <span className="h-px w-4 bg-neutral-300" />}
            </li>
          ))}
        </ol>

        <div className="rounded-2xl border border-neutral-200 bg-white p-8 shadow-sm space-y-6">
          {step === 0 && (
            <>
              <div className="space-y-2">
                <div className="h-10 w-10 rounded-xl bg-black text-white flex items-center justify-center shadow-sm"><Sparkles className="h-5 w-5" /></div>
                <h1 className="text-2xl font-bold tracking-tight text-neutral-900">Welcome to Memora</h1>
                <p className="text-sm text-neutral-500">Step 1 of 4. Tell us who you are.</p>
              </div>
              <label className="block space-y-1.5"><span className="text-xs font-semibold text-neutral-700">Display name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} className={field} /></label>
              <label className="block space-y-1.5"><span className="text-xs font-semibold text-neutral-700">Organization (optional)</span>
                <input value={organization} onChange={(e) => setOrganization(e.target.value)} maxLength={100} className={field} /></label>
              <label className="block space-y-1.5"><span className="text-xs font-semibold text-neutral-700">Role (optional)</span>
                <input value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} maxLength={100} className={field} /></label>
            </>
          )}

          {step === 1 && (
            <>
              <div className="space-y-1">
                <h1 className="text-2xl font-bold tracking-tight text-neutral-900">Your preferences</h1>
                <p className="text-sm text-neutral-500">Step 2 of 4. Change any of this later in Settings.</p>
              </div>
              <div className="grid gap-2">
                {USE_CASES.map((u) => {
                  const on = useCases.includes(u.id);
                  return (
                    <button key={u.id} type="button" aria-pressed={on} onClick={() => toggleUse(u.id)}
                      className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-left transition ${on ? 'border-black bg-neutral-50' : 'border-neutral-200 hover:border-neutral-400'}`}>
                      <span><span className="block text-sm font-semibold text-neutral-900">{u.label}</span><span className="block text-xs text-neutral-500">{u.hint}</span></span>
                      {on && <Check className="h-4 w-4 text-black" />}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2" role="radiogroup" aria-label="Theme">
                {(['light', 'dark', 'system'] as const).map((t) => (
                  <button key={t} type="button" role="radio" aria-checked={theme === t} onClick={() => setTheme(t)}
                    className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold capitalize ${theme === t ? 'border-black bg-neutral-50' : 'border-neutral-200 text-neutral-500'}`}>{t}</button>
                ))}
              </div>
              <Toggle on={aiSummaries} onClick={() => setAiSummaries((v) => !v)} label="Offer AI summaries" hint="AI only runs when you ask for it" />
              <Toggle on={notif.sharing} onClick={() => setNotif((n) => ({ ...n, sharing: !n.sharing }))} label="Email me about shared notes" />
              <Toggle on={notif.tasks} onClick={() => setNotif((n) => ({ ...n, tasks: !n.tasks }))} label="Email me about task reminders" />
              <Toggle on={notif.product} onClick={() => setNotif((n) => ({ ...n, product: !n.product }))} label="Product news" />
            </>
          )}

          {step === 2 && (
            <>
              <div className="space-y-1">
                <h1 className="text-2xl font-bold tracking-tight text-neutral-900">Set up your workspace</h1>
                <p className="text-sm text-neutral-500">Step 3 of 4. Initial configuration.</p>
              </div>
              <label className="block space-y-1.5"><span className="text-xs font-semibold text-neutral-700">Workspace name</span>
                <input value={workspaceName} onChange={(e) => setWorkspaceName(e.target.value)} maxLength={100} className={field} /></label>
              <label className="block space-y-1.5"><span className="text-xs font-semibold text-neutral-700">First notebook (folder)</span>
                <input value={firstNotebook} onChange={(e) => setFirstNotebook(e.target.value)} maxLength={100} className={field} /></label>
              <label className="block space-y-1.5"><span className="text-xs font-semibold text-neutral-700">Time zone</span>
                <input value={timezone} onChange={(e) => setTimezone(e.target.value)} maxLength={60} className={field} /></label>
              <div className="flex gap-2" role="radiogroup" aria-label="Default view">
                {(['cards', 'list'] as const).map((v) => (
                  <button key={v} type="button" role="radio" aria-checked={defaultView === v} onClick={() => setDefaultView(v)}
                    className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold capitalize ${defaultView === v ? 'border-black bg-neutral-50' : 'border-neutral-200 text-neutral-500'}`}>{v} view</button>
                ))}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="space-y-1">
                <h1 className="text-2xl font-bold tracking-tight text-neutral-900">Launch checklist</h1>
                <p className="text-sm text-neutral-500">Step 4 of 4. Do these any time from the dashboard; none block you.</p>
              </div>
              <ul className="space-y-2" aria-label="Launch checklist">
                {checklist.map((c) => (
                  <li key={c.id} className="flex items-center justify-between rounded-xl border border-neutral-200 px-4 py-2.5 text-sm">
                    <span className="flex items-center gap-2">
                      {c.done ? <Check className="h-4 w-4" /> : <Circle className="h-4 w-4 text-neutral-300" />}
                      <span className={c.done ? 'text-neutral-400 line-through' : 'text-neutral-900'}>{c.label}</span>
                    </span>
                    {c.id === 'verify' && !c.done && (
                      <button type="button" onClick={resend} className="text-xs font-semibold underline">Resend email</button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}

          <div className="flex items-center justify-between pt-2">
            {step > 0 ? (
              <button type="button" onClick={() => setStep(step - 1)} className="flex items-center gap-1.5 text-xs font-semibold text-neutral-600 hover:text-black">
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>
            ) : <span />}
            {step < 3 ? (
              <button type="button" onClick={saveAndNext} disabled={saving || !canContinue}
                className="flex items-center gap-1.5 rounded-lg bg-black px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-40">
                {saving ? 'Saving...' : 'Continue'} <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button type="button" onClick={finish} disabled={saving}
                className="flex items-center gap-1.5 rounded-lg bg-black px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-60">
                {saving ? 'Finishing...' : 'Finish onboarding'} <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
