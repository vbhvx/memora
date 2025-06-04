import { open } from '@/server/errors/route';
import { resetPasswordSchema } from '@/server/validation/schemas';
import { resetPassword } from '@/server/services/identity-service';

export const POST = open(async ({ body, info }) => {
  const { token, password } = resetPasswordSchema.parse(body);
  await resetPassword(token, password, info);
  return { ok: true };
});
