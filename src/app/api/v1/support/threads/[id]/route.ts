import { z } from 'zod';
import { authed } from '@/server/errors/route';
import { replySchema } from '@/server/validation/schemas';
import { getThread, replyToThread, setThreadStatus } from '@/server/services/support-service';

export const dynamic = 'force-dynamic';
export const GET = authed<{ id: string }>(async ({ user, params }) => getThread(user.id, params.id));
export const POST = authed<{ id: string }>(async ({ user, params, body }) => {
  await replyToThread(user.id, params.id, replySchema.parse(body).body);
  return { ok: true };
});
export const PATCH = authed<{ id: string }>(async ({ user, params, body }) => {
  const { status } = z.object({ status: z.enum(['open', 'closed']) }).parse(body);
  await setThreadStatus(user.id, params.id, status);
  return { ok: true };
});
