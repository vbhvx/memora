import { authed } from '@/server/errors/route';
import { resendVerification } from '@/server/services/identity-service';

export const POST = authed(async ({ user }) => {
  await resendVerification(user.id);
  return { ok: true };
});
