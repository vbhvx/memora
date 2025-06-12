'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { AppShell } from '@/components/layout/AppShell';
import { apiFetch } from '@/lib/api-client';
import {
  Sparkles,
  Pin,
  Clock,
  CheckSquare,
  FileText,
  ArrowRight,
  Folder as FolderIcon,
  Bell,
  MessageSquare,
} from 'lucide-react';

interface NoteItem {
  id: string;
  title: string;
  plainText: string;
  isPinned: boolean;
  folderId: string | null;
  updatedAt: string;
  tags?: Array<{ id: string; name: string }>;
  folder?: { id: string; name: string } | null;
}

interface Overview {
  plan: { key: string; name: string; limits: Record<string, number | null> };
  usage: Record<string, number>;
  stats: { notes: number; openTasks: number; aiRunsThisMonth: number; unreadNotifications: number; openConversations: number };
  checklist: Array<{ id: string; label: string; href: string; done: boolean }>;
  activity: Array<{ id: string; label: string; detail: string | null; createdAt: string }>;
}

interface TaskItem {
  id: string;
  title: string;
  status: string;
  priority: string;
  dueAt: string | null;
  sourceNoteId: string | null;
  sourceNote?: { id: string; title: string };
}

export function Dashboard() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [quickTitle, setQuickTitle] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadDashboardData = async () => {
    try {
      const [notesRes, tasksRes] = await Promise.all([
        apiFetch<{ notes: NoteItem[] }>('/api/v1/notes?limit=10'),
        apiFetch<{ tasks: TaskItem[] }>('/api/v1/tasks?status=todo'),
      ]);
      setNotes(notesRes.notes);
      setTasks(tasksRes.tasks);
      apiFetch<Overview>('/api/v1/account/overview').then(setOverview).catch(() => {});
    } catch {
      // Handled silently
    }
  };

  useEffect(() => {
    if (user) {
      loadDashboardData();
    }
  }, [user]);

  const handleQuickCapture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    setIsSubmitting(true);
    try {
      const res = await apiFetch<{ note: NoteItem }>('/api/v1/notes', {
        method: 'POST',
        body: JSON.stringify({
          title: quickTitle.trim(),
          content: '',
          plainText: '',
        }),
      });
      router.push(`/notes/${res.note.id}`);
    } catch (err) {
      console.error(err);
      setIsSubmitting(false);
    }
  };

  const handleTaskToggle = async (taskId: string, currentStatus: string) => {
    try {
      const nextStatus = currentStatus === 'done' ? 'todo' : 'done';
      await apiFetch(`/api/v1/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    } catch (err) {
      console.error(err);
    }
  };

  if (isLoading || !user) {
    return (
      <div className="flex h-screen items-center justify-center text-slate-400">
        Loading Memora...
      </div>
    );
  }

  const pinnedNotes = notes.filter((n) => n.isPinned);

  return (
    <AppShell>
      <div className="max-w-6xl mx-auto px-4 py-8 sm:px-6 space-y-8">
        {/* Welcome & Quick Capture Banner */}
        <div className="rounded-2xl bg-black border border-neutral-800 p-6 sm:p-8 text-white shadow-sm relative overflow-hidden">
          <div className="relative z-10 max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-neutral-300 border border-neutral-700">
              <Sparkles className="h-3.5 w-3.5 text-neutral-200" />
              <span>AI-Powered Knowledge & Action Management</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Welcome back, {user.name}
            </h1>
            <p className="text-sm text-neutral-400">
              Capture thoughts once, find them when you need them, and turn ideas into actionable tasks.
            </p>

            {/* Quick Capture Box */}
            <form onSubmit={handleQuickCapture} className="pt-2 flex gap-2">
              <input
                type="text"
                placeholder="Quick capture: Type a thought, meeting, or idea..."
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                className="flex-1 rounded-xl bg-neutral-900 border border-neutral-700 px-4 py-2.5 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-neutral-400"
              />
              <button
                type="submit"
                disabled={isSubmitting || !quickTitle.trim()}
                className="rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-black shadow-sm hover:bg-neutral-200 transition disabled:opacity-50"
              >
                Capture Note
              </button>
            </form>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          {[
            { icon: FileText, label: 'Notes', value: overview?.stats.notes ?? notes.length, href: '/notes' },
            { icon: CheckSquare, label: 'Open Tasks', value: overview?.stats.openTasks ?? tasks.length, href: '/tasks' },
            { icon: Sparkles, label: 'AI runs this month', value: overview?.stats.aiRunsThisMonth ?? 0, href: '/analytics' },
            { icon: Bell, label: 'Notifications', value: overview?.stats.unreadNotifications ?? 0, href: '/notifications' },
            { icon: MessageSquare, label: 'Conversations', value: overview?.stats.openConversations ?? 0, href: '/messages' },
          ].map(({ icon: Icon, label, value, href }) => (
            <Link key={label} href={href} className="rounded-xl bg-white border border-neutral-200 p-4 shadow-xs hover:border-black transition">
              <div className="flex items-center gap-2 text-neutral-500 text-xs font-medium">
                <Icon className="h-4 w-4 text-neutral-900" />
                <span>{label}</span>
              </div>
              <div className="text-2xl font-bold text-neutral-900 mt-2">{value}</div>
            </Link>
          ))}
        </div>

        {/* Quick actions */}
        <div className="flex flex-wrap gap-2" aria-label="Quick actions">
          {[
            { href: '/templates', label: 'Browse templates' },
            { href: '/tasks', label: 'Review AI tasks' },
            { href: '/security', label: 'Create API key' },
            { href: '/help', label: 'Get help' },
          ].map((a) => (
            <Link key={a.href} href={a.href} className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition">
              {a.label}
            </Link>
          ))}
        </div>

        {overview && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {overview.checklist.some((c) => !c.done) && (
              <div className="rounded-xl bg-white border border-neutral-200 p-4 shadow-xs space-y-2" aria-label="Get started">
                <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500">Get started ({overview.checklist.filter((c) => c.done).length}/{overview.checklist.length})</h2>
                <ul className="space-y-1.5 text-xs">
                  {overview.checklist.map((c) => (
                    <li key={c.id} className="flex items-center gap-2">
                      <span className={`h-3.5 w-3.5 rounded-full border ${c.done ? 'bg-black border-black' : 'border-neutral-300'}`} aria-hidden />
                      <Link href={c.href} className={c.done ? 'text-neutral-400 line-through' : 'text-neutral-900 hover:underline'}>{c.label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="rounded-xl bg-white border border-neutral-200 p-4 shadow-xs space-y-2" aria-label="Plan usage">
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500 flex justify-between">
                <span>Plan usage</span><Link href="/billing" className="normal-case font-semibold text-neutral-900 hover:underline">{overview.plan.name}</Link>
              </h2>
              {([['notes', 'Notes'], ['aiRuns', 'AI runs (month)'], ['shares', 'Share links'], ['apiKeys', 'API keys']] as const).map(([k, label]) => {
                const max = overview.plan.limits[k];
                return (
                  <div key={k} className="text-xs">
                    <div className="flex justify-between"><span>{label}</span><b>{overview.usage[k]} / {max ?? 'unlimited'}</b></div>
                    <div className="h-1.5 rounded bg-neutral-200 mt-1"><div className="h-1.5 rounded bg-black" style={{ width: `${max ? Math.min(100, (overview.usage[k] / max) * 100) : 3}%` }} /></div>
                  </div>
                );
              })}
            </div>
            <div className="rounded-xl bg-white border border-neutral-200 p-4 shadow-xs space-y-2" aria-label="Recent activity">
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500 flex justify-between">
                <span>Recent activity</span><Link href="/profile" className="normal-case font-semibold text-neutral-900 hover:underline">All</Link>
              </h2>
              <ul className="space-y-1.5 text-xs">
                {overview.activity.map((a) => (
                  <li key={a.id} className="flex justify-between gap-2"><span className="truncate">{a.label}</span><span className="text-neutral-400 shrink-0">{new Date(a.createdAt).toLocaleDateString()}</span></li>
                ))}
                {overview.activity.length === 0 && <li className="text-neutral-400">Nothing yet.</li>}
              </ul>
            </div>
          </div>
        )}

        {/* Pinned Notes Grid */}
        {pinnedNotes.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
                <Pin className="h-4 w-4 text-neutral-700" />
                <span>Pinned Notes</span>
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {pinnedNotes.map((note) => (
                <Link
                  key={note.id}
                  href={`/notes/${note.id}`}
                  className="group rounded-xl border border-neutral-300 bg-neutral-50/50 p-4 shadow-xs hover:border-black hover:shadow-sm transition flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <h3 className="font-semibold text-neutral-900 group-hover:text-black line-clamp-1">
                      {note.title}
                    </h3>
                    <p className="text-xs text-neutral-600 line-clamp-3">
                      {note.plainText || 'No content yet...'}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between text-[11px] text-neutral-400">
                    <span>{new Date(note.updatedAt).toLocaleDateString()}</span>
                    <Pin className="h-3 w-3 text-neutral-700" />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Two Column Layout: Recent Notes & Pending Action Tasks */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Recent Notes (2 Cols) */}
          <div className="lg:col-span-2 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-neutral-500" />
                <span>Recent Notes</span>
              </h2>
              <Link
                href="/notes"
                className="text-xs font-semibold text-neutral-900 hover:underline flex items-center gap-1"
              >
                View all notes <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            <div className="bg-white rounded-xl border border-neutral-200 divide-y divide-neutral-100 shadow-xs overflow-hidden">
              {notes.map((note) => (
                <Link
                  key={note.id}
                  href={`/notes/${note.id}`}
                  className="flex items-center justify-between p-4 hover:bg-neutral-50 transition group"
                >
                  <div className="space-y-1 min-w-0 pr-4">
                    <div className="flex items-center gap-2">
                      <h3 className="font-medium text-neutral-900 group-hover:text-black truncate text-sm">
                        {note.title}
                      </h3>
                      {note.isPinned && <Pin className="h-3 w-3 text-neutral-700 flex-shrink-0" />}
                    </div>
                    <p className="text-xs text-neutral-600 truncate max-w-lg">
                      {note.plainText || 'Empty note'}
                    </p>
                    <div className="flex items-center gap-2 text-[11px] text-neutral-400 pt-0.5">
                      {note.folder && (
                        <span className="flex items-center gap-1 text-neutral-600">
                          <FolderIcon className="h-2.5 w-2.5" />
                          <span>{note.folder.name}</span>
                        </span>
                      )}
                      {(note.tags || []).map((t) => (
                        <span
                          key={t.id}
                          className="bg-neutral-100 border border-neutral-200 px-1.5 py-0.2 rounded text-[10px] text-neutral-700 font-medium"
                        >
                          #{t.name}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="text-xs text-neutral-400 flex-shrink-0">
                    {new Date(note.updatedAt).toLocaleDateString()}
                  </div>
                </Link>
              ))}

              {notes.length === 0 && (
                <div className="p-8 text-center text-neutral-400 text-xs">
                  No notes yet. Type an idea above to create your first note!
                </div>
              )}
            </div>
          </div>

          {/* Pending Action Tasks Widget (1 Col) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
                <CheckSquare className="h-4 w-4 text-neutral-700" />
                <span>Action Items</span>
              </h2>
              <Link
                href="/tasks"
                className="text-xs font-semibold text-neutral-900 hover:underline flex items-center gap-1"
              >
                All tasks <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            <div className="bg-white rounded-xl border border-neutral-200 p-4 shadow-xs space-y-3">
              {tasks.slice(0, 5).map((task) => (
                <div
                  key={task.id}
                  className="flex items-start gap-3 p-2 rounded-lg border border-neutral-100 hover:bg-neutral-50 transition text-xs"
                >
                  <input
                    type="checkbox"
                    checked={task.status === 'done'}
                    onChange={() => handleTaskToggle(task.id, task.status)}
                    className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-black focus:ring-black accent-black cursor-pointer"
                  />
                  <div className="flex-1 space-y-0.5 min-w-0">
                    <div className="font-medium text-neutral-900 line-clamp-2">{task.title}</div>
                    {task.sourceNote && (
                      <Link
                        href={`/notes/${task.sourceNote.id}`}
                        className="text-[11px] text-neutral-700 hover:underline hover:text-black block truncate"
                      >
                        Source: {task.sourceNote.title}
                      </Link>
                    )}
                  </div>
                </div>
              ))}

              {tasks.length === 0 && (
                <p className="text-xs text-neutral-400 italic py-4 text-center">
                  No pending action items. Use AI task extraction inside any note to generate tasks!
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
