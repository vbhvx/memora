import { NextRequest, NextResponse } from 'next/server';
import { clientInfo, MFA_COOKIE_NAME, mfaCookie, readMfaToken, sessionCookie } from '@/server/auth/session';
import { ApiError, formatErrorResponse } from '@/server/errors/api-error';
import { mfaVerifySchema } from '@/server/validation/schemas';
import { completeMfa } from '@/server/services/mfa-service';

export async function POST(req: NextRequest) {
  try {
    const userId = await readMfaToken(req.cookies.get(MFA_COOKIE_NAME)?.value);
    if (!userId) throw ApiError.unauthorized('Your sign-in expired. Enter your password again.');
    const { method, code } = mfaVerifySchema.parse(await req.json());
    const result = await completeMfa(userId, method, code, clientInfo(req));
    if (result.status !== 'ok') throw ApiError.unauthorized();
    const response = NextResponse.json({ user: result.user, token: result.token });
    response.cookies.set(sessionCookie(result.token));
    response.cookies.set(mfaCookie(''));
    return response;
  } catch (err) {
    return formatErrorResponse(err);
  }
}
