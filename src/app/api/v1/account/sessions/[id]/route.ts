import { authed } from '@/server/errors/route';
import { revokeSession } from '@/server/services/identity-service';

export const DELETE = authed<{ id: string }>(async ({ user, params }) => {
  await revokeSession(user.id, params.id);
  return { ok: true };
});
