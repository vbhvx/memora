import { authed } from '@/server/errors/route';
import { removeCard, setDefaultCard } from '@/server/services/billing-service';

export const PATCH = authed<{ id: string }>(async ({ user, params }) => {
  await setDefaultCard(user.id, params.id);
  return { ok: true };
});
export const DELETE = authed<{ id: string }>(async ({ user, params }) => {
  await removeCard(user.id, params.id);
  return { ok: true };
});
