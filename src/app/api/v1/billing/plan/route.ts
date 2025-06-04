import { authed } from '@/server/errors/route';
import { changePlanSchema } from '@/server/validation/schemas';
import { changePlan } from '@/server/services/billing-service';

export const POST = authed(async ({ user, body }) => {
  const { plan } = changePlanSchema.parse(body);
  await changePlan(user.id, plan);
  return { ok: true };
});
