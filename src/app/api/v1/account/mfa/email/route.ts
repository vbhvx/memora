import { z } from 'zod';
import { authed } from '@/server/errors/route';
import { setEmailOtp } from '@/server/services/mfa-service';

export const PUT = authed(async ({ user, body }) => {
  const { enabled } = z.object({ enabled: z.boolean() }).parse(body);
  await setEmailOtp(user.id, enabled);
  return { ok: true };
});
