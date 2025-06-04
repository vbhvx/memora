import { NextRequest, NextResponse } from 'next/server';
import { MFA_COOKIE_NAME, readMfaToken } from '@/server/auth/session';
import { ApiError, formatErrorResponse } from '@/server/errors/api-error';
import { sendEmailOtp } from '@/server/services/mfa-service';

export async function POST(req: NextRequest) {
  try {
    const userId = await readMfaToken(req.cookies.get(MFA_COOKIE_NAME)?.value);
    if (!userId) throw ApiError.unauthorized('Your sign-in expired. Enter your password again.');
    await sendEmailOtp(userId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return formatErrorResponse(err);
  }
}
