import { authed } from '@/server/errors/route';
import { createThreadSchema } from '@/server/validation/schemas';
import { createThread, listThreads } from '@/server/services/support-service';

export const dynamic = 'force-dynamic';
export const GET = authed(async ({ user }) => ({ threads: await listThreads(user.id) }));
export const POST = authed(async ({ user, body }) => {
  const { subject, body: text } = createThreadSchema.parse(body);
  return { thread: await createThread(user.id, subject, text) };
});
