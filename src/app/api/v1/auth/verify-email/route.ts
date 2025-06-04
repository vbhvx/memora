import { open } from '@/server/errors/route';
import { verifyEmailSchema } from '@/server/validation/schemas';
import { verifyEmail } from '@/server/services/identity-service';

export const POST = open(async ({ body }) => {
  const { token } = verifyEmailSchema.parse(body);
  const user = await verifyEmail(token);
  return { ok: true, email: user.email };
});
