import { authed } from '@/server/errors/route';
import { revokeAllSessions } from '@/server/services/identity-service';
import { recordActivity } from '@/server/services/events';

export const POST = authed(async ({ user }) => {
  await revokeAllSessions(user.id, user.sid);
  await recordActivity(user.id, 'session.revoked_others');
  return { ok: true };
});
