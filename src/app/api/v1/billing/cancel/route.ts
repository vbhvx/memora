import { authed } from '@/server/errors/route';
import { cancelSubscription } from '@/server/services/billing-service';

export const POST = authed(async ({ user }) => {
  await cancelSubscription(user.id);
  return { ok: true };
});
