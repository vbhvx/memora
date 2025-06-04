import { authed } from '@/server/errors/route';
import { resumeSubscription } from '@/server/services/billing-service';

export const POST = authed(async ({ user }) => {
  await resumeSubscription(user.id);
  return { ok: true };
});
