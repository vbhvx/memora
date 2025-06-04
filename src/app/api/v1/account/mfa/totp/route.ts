import { z } from 'zod';
import { authed } from '@/server/errors/route';
import { confirmPasswordSchema } from '@/server/validation/schemas';
import { beginTotpSetup, confirmTotpSetup, disableTotp } from '@/server/services/mfa-service';

export const POST = authed(async ({ user }) => beginTotpSetup(user.id));
export const PUT = authed(async ({ user, body }) => {
  const { code } = z.object({ code: z.string().min(6).max(12) }).parse(body);
  return { recoveryCodes: await confirmTotpSetup(user.id, code) };
});
export const DELETE = authed(async ({ user, body }) => {
  const { password } = confirmPasswordSchema.parse(body);
  await disableTotp(user.id, password);
  return { ok: true };
});
