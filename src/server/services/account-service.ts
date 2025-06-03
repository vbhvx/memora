import { and, count, desc, eq, gte, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  activityEvents,
  aiProcessingJobs,
  apiKeys,
  folders,
  noteShares,
  notes,
  notifications,
  supportThreads,
  tasks,
  users,
} from '@/db/schema';
import { ApiError } from '../errors/api-error';
import { PLANS, planOf } from '@/lib/plans';
import { activityLabel } from '@/lib/activity-labels';
import { usageOf } from './usage-service';
import { newId } from '../security/crypto';
import { recordActivity } from './events';

const c = async (q: Promise<Array<{ c: number }>>) => (await q)[0]?.c ?? 0;

export async function getChecklist(userId: string) {
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  const [notesN, aiN, taskN, shareN, keyN] = await Promise.all([
    c(db.select({ c: count() }).from(notes).where(eq(notes.ownerId, userId))),
    c(db.select({ c: count() }).from(aiProcessingJobs).where(eq(aiProcessingJobs.userId, userId))),
    c(db.select({ c: count() }).from(tasks).where(and(eq(tasks.ownerId, userId), isNotNull(tasks.sourceNoteId)))),
    c(db.select({ c: count() }).from(noteShares).where(eq(noteShares.createdBy, userId))),
    c(db.select({ c: count() }).from(apiKeys).where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))),
  ]);
  return [
    { id: 'workspace', label: 'Set up your workspace', href: '/onboarding', done: !!u?.preferences?.workspaceName },
    { id: 'verify', label: 'Verify your email', href: '/security', done: !!u?.emailVerifiedAt },
    { id: 'note', label: 'Write your first note', href: '/notes', done: notesN > 0 },
    { id: 'ai', label: 'Run an AI action on a note', href: '/notes', done: aiN > 0 },
    { id: 'tasks', label: 'Approve AI suggestions as tasks', href: '/tasks', done: taskN > 0 },
    { id: 'share', label: 'Share a note', href: '/notes', done: shareN > 0 },
    { id: 'apikey', label: 'Create an API key', href: '/security', done: keyN > 0 },
  ];
}

export async function getOverview(userId: string) {
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  if (!u) throw ApiError.notFound('User not found.');
  const plan = planOf(u.plan);
  const [usage, openTasks, unread, threads, recent, checklist] = await Promise.all([
    usageOf(userId),
    c(db.select({ c: count() }).from(tasks).where(and(eq(tasks.ownerId, userId), sql`${tasks.status} <> 'done'`))),
    c(db.select({ c: count() }).from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))),
    c(db.select({ c: count() }).from(supportThreads).where(and(eq(supportThreads.userId, userId), eq(supportThreads.status, 'open')))),
    db.select().from(activityEvents).where(eq(activityEvents.userId, userId)).orderBy(desc(activityEvents.createdAt)).limit(8),
    getChecklist(userId),
  ]);
  return {
    plan: { key: plan.key, name: plan.name, limits: plan.limits },
    usage,
    stats: { notes: usage.notes, openTasks, aiRunsThisMonth: usage.aiRuns, unreadNotifications: unread, openConversations: threads },
    checklist,
    activity: recent.map((a) => ({ id: a.id, label: activityLabel(a.action), detail: a.detail, createdAt: a.createdAt.toISOString() })),
  };
}

export async function listActivity(userId: string, limit = 50) {
  const rows = await db.select().from(activityEvents).where(eq(activityEvents.userId, userId)).orderBy(desc(activityEvents.createdAt)).limit(limit);
  return rows.map((a) => ({ id: a.id, label: activityLabel(a.action), detail: a.detail, createdAt: a.createdAt.toISOString() }));
}

export async function listNotifications(userId: string) {
  return db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(100);
}

export async function markAllRead(userId: string) {
  await db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
}

export async function markRead(userId: string, id: string) {
  await db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, userId), eq(notifications.id, id)));
}

/** Writing and AI usage over the last N days (7, 14, 30 or 90). */
export async function getAnalytics(userId: string, days: number) {
  const since = new Date(Date.now() - days * 86_400_000);
  const day = (col: any) => sql<string>`to_char(date_trunc('day', ${col}), 'YYYY-MM-DD')`;
  const [created, ai, doneTasks, byOp, totals] = await Promise.all([
    db.select({ d: day(notes.createdAt), c: count() }).from(notes).where(and(eq(notes.ownerId, userId), gte(notes.createdAt, since))).groupBy(day(notes.createdAt)),
    db.select({ d: day(aiProcessingJobs.createdAt), c: count() }).from(aiProcessingJobs).where(and(eq(aiProcessingJobs.userId, userId), gte(aiProcessingJobs.createdAt, since))).groupBy(day(aiProcessingJobs.createdAt)),
    db.select({ d: day(tasks.completedAt), c: count() }).from(tasks).where(and(eq(tasks.ownerId, userId), isNotNull(tasks.completedAt), gte(tasks.completedAt, since))).groupBy(day(tasks.completedAt)),
    db.select({ op: aiProcessingJobs.operation, status: aiProcessingJobs.status, c: count() }).from(aiProcessingJobs).where(and(eq(aiProcessingJobs.userId, userId), gte(aiProcessingJobs.createdAt, since))).groupBy(aiProcessingJobs.operation, aiProcessingJobs.status),
    db.select({
      words: sql<number>`coalesce(sum(array_length(regexp_split_to_array(trim(${notes.plainText}), '\\s+'), 1)), 0)::int`,
    }).from(notes).where(and(eq(notes.ownerId, userId), isNull(notes.deletedAt), gte(notes.updatedAt, since))),
  ]);
  const series: Array<{ date: string; notesCreated: number; aiRuns: number; tasksDone: number }> = [];
  const map = (rows: Array<{ d: string; c: number }>) => new Map(rows.map((r) => [r.d, r.c]));
  const [mc, ma, md] = [map(created), map(ai), map(doneTasks)];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
    series.push({ date: d, notesCreated: mc.get(d) ?? 0, aiRuns: ma.get(d) ?? 0, tasksDone: md.get(d) ?? 0 });
  }
  const sum = (k: 'notesCreated' | 'aiRuns' | 'tasksDone') => series.reduce((a, s) => a + s[k], 0);
  const failed = byOp.filter((r) => r.status === 'failed').reduce((a, r) => a + r.c, 0);
  return {
    days,
    totals: { notesCreated: sum('notesCreated'), aiRuns: sum('aiRuns'), tasksDone: sum('tasksDone'), aiFailures: failed, wordsEdited: Number(totals[0]?.words ?? 0) },
    byOperation: byOp.map((r) => ({ operation: r.op, status: r.status, count: r.c })),
    series,
  };
}

/** Step 3 of onboarding creates the first notebook (a folder) when none with that name exists. */
export async function ensureNotebook(userId: string, name: string) {
  const [existing] = await db.select({ id: folders.id }).from(folders).where(and(eq(folders.ownerId, userId), eq(folders.name, name)));
  if (existing) return existing.id;
  const id = newId('fld');
  await db.insert(folders).values({ id, ownerId: userId, name });
  return id;
}

export { recordActivity, PLANS };
