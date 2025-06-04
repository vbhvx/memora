import { NextRequest, NextResponse } from 'next/server';
import { registerSchema } from '@/server/validation/schemas';
import { sessionCookie, clientInfo } from '@/server/auth/session';
import { formatErrorResponse } from '@/server/errors/api-error';
import { signUp } from '@/server/services/identity-service';

export async function POST(req: NextRequest) {
  try {
    const data = registerSchema.parse(await req.json());
    const { user, token } = await signUp(data, clientInfo(req));
    const response = NextResponse.json({ user, token });
    response.cookies.set(sessionCookie(token));
    return response;
  } catch (err) {
    return formatErrorResponse(err);
  }
}
