import { NextResponse } from 'next/server';
import { authed } from '@/server/errors/route';
import { confirmPasswordSchema } from '@/server/validation/schemas';
import { deactivateAccount } from '@/server/services/identity-service';
import { clearedSessionCookie } from '@/server/auth/session';

export const POST = authed(async ({ user, body }) => {
  const { password } = confirmPasswordSchema.parse(body);
  await deactivateAccount(user.id, password);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(clearedSessionCookie());
  return res;
});
