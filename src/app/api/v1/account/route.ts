import { NextResponse } from 'next/server';
import { authed } from '@/server/errors/route';
import { confirmPasswordSchema } from '@/server/validation/schemas';
import { deleteAccount } from '@/server/services/identity-service';
import { clearedSessionCookie } from '@/server/auth/session';

// Permanent. Needs the password (or the account email for accounts that have none).
export const DELETE = authed(async ({ user, body }) => {
  const { password } = confirmPasswordSchema.parse(body);
  await deleteAccount(user.id, password);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(clearedSessionCookie());
  return res;
});
