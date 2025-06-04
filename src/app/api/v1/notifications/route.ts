import { z } from 'zod';
import { authed } from '@/server/errors/route';
import { listNotifications, markAllRead, markRead } from '@/server/services/account-service';

export const dynamic = 'force-dynamic';
export const GET = authed(async ({ user }) => {
  const items = await listNotifications(user.id);
  return { notifications: items, unread: items.filter((n) => !n.readAt).length };
});
// Mark one (id) or every notification read.
export const POST = authed(async ({ user, body }) => {
  const { id } = z.object({ id: z.string().optional() }).parse(body);
  if (id) await markRead(user.id, id);
  else await markAllRead(user.id);
  return { ok: true };
});
