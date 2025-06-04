import { authed } from '@/server/errors/route';
import { changePasswordSchema } from '@/server/validation/schemas';
import { changePassword } from '@/server/services/identity-service';

export const POST = authed(async ({ user, body, info }) => {
  const { currentPassword, newPassword } = changePasswordSchema.parse(body);
  await changePassword(user.id, currentPassword, newPassword, user.sid, info);
  return { ok: true };
});
