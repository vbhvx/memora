import { open } from '@/server/errors/route';
import { forgotPasswordSchema } from '@/server/validation/schemas';
import { requestPasswordReset } from '@/server/services/identity-service';

// Same answer whether or not the address has an account.
export const POST = open(async ({ body, info }) => {
  const { email } = forgotPasswordSchema.parse(body);
  await requestPasswordReset(email, info);
  return { ok: true, message: 'If that address has an account, a reset link is on its way.' };
});
