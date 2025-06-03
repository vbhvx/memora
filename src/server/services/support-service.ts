import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { supportMessages, supportThreads } from '@/db/schema';
import { ApiError } from '../errors/api-error';
import { rateLimit } from '../security/rate-limit';
import { newId } from '../security/crypto';
import { notify } from './events';

/** Support threads are stored in the app. Nobody replies automatically except one acknowledgement. */
export async function listThreads(userId: string) {
  return db.select().from(supportThreads).where(eq(supportThreads.userId, userId)).orderBy(desc(supportThreads.updatedAt));
}

export async function createThread(userId: string, subject: string, body: string) {
  rateLimit('support', userId, 10, 600);
  const id = newId('thr');
  const [thread] = await db.insert(supportThreads).values({ id, userId, subject }).returning();
  await db.insert(supportMessages).values([
    { id: newId('msg'), threadId: id, author: 'user', body },
    {
      id: newId('msg'),
      threadId: id,
      author: 'support',
      body: 'Thanks for writing in. Your message is saved here and a person will read it. This is a demo inbox, so replies are not guaranteed.',
    },
  ]);
  await notify(userId, 'Support request received', subject, '/messages');
  return thread;
}

async function owned(userId: string, threadId: string) {
  const [t] = await db.select().from(supportThreads).where(and(eq(supportThreads.id, threadId), eq(supportThreads.userId, userId)));
  if (!t) throw ApiError.notFound('Conversation not found.');
  return t;
}

export async function getThread(userId: string, threadId: string) {
  const thread = await owned(userId, threadId);
  const messages = await db.select().from(supportMessages).where(eq(supportMessages.threadId, threadId)).orderBy(supportMessages.createdAt);
  return { thread, messages };
}

export async function replyToThread(userId: string, threadId: string, body: string) {
  rateLimit('support', userId, 20, 600);
  const t = await owned(userId, threadId);
  if (t.status === 'closed') throw ApiError.conflict('This conversation is closed. Reopen it to reply.');
  await db.insert(supportMessages).values({ id: newId('msg'), threadId, author: 'user', body });
  await db.update(supportThreads).set({ updatedAt: new Date() }).where(eq(supportThreads.id, threadId));
}

export async function setThreadStatus(userId: string, threadId: string, status: 'open' | 'closed') {
  await owned(userId, threadId);
  await db.update(supportThreads).set({ status, updatedAt: new Date() }).where(eq(supportThreads.id, threadId));
}
