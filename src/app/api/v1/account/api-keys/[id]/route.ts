import { authed } from '@/server/errors/route';
import { revokeApiKey } from '@/server/services/apikey-service';

export const DELETE = authed<{ id: string }>(async ({ user, params }) => {
  await revokeApiKey(user.id, params.id);
  return { ok: true };
});
