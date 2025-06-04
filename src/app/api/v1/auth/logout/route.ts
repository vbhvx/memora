import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, authenticateToken, clearedSessionCookie } from '@/server/auth/session';
import { logoutSession } from '@/server/services/identity-service';

export async function POST(req: NextRequest) {
  // Revokes the server-side session so a copied cookie stops working too.
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = token ? await authenticateToken(token).catch(() => null) : null;
  await logoutSession(user?.sid);
  const response = NextResponse.json({ success: true, message: 'Logged out successfully.' });
  response.cookies.set(clearedSessionCookie());
  return response;
}
