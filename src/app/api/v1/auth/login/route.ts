import { NextRequest, NextResponse } from 'next/server';
import { loginSchema } from '@/server/validation/schemas';
import { clientInfo, createMfaToken, mfaCookie, sessionCookie } from '@/server/auth/session';
import { ApiError, formatErrorResponse } from '@/server/errors/api-error';
import { login } from '@/server/services/identity-service';

export async function POST(req: NextRequest) {
  try {
    const data = loginSchema.parse(await req.json());
    const result = await login(data, clientInfo(req));

    if (result.status === 'deactivated') {
      // Reached only with the correct password.
      throw ApiError.of('ACCOUNT_DEACTIVATED', 'This account is deactivated. You can reactivate it and log in.', 403);
    }
    if (result.status === 'mfa') {
      const response = NextResponse.json({ mfaRequired: true, methods: result.methods });
      response.cookies.set(mfaCookie(await createMfaToken(result.userId)));
      return response;
    }
    const response = NextResponse.json({ user: result.user, token: result.token });
    response.cookies.set(sessionCookie(result.token));
    return response;
  } catch (err) {
    return formatErrorResponse(err);
  }
}
