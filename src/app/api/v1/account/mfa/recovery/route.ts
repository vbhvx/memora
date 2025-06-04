import { authed } from '@/server/errors/route';
import { confirmPasswordSchema } from '@/server/validation/schemas';
import { regenerateRecoveryCodes } from '@/server/services/mfa-service';

export const POST = authed(async ({ user, body }) => {
  const { password } = confirmPasswordSchema.parse(body);
  return { recoveryCodes: await regenerateRecoveryCodes(user.id, password) };
});
