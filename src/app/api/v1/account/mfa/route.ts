import { authed } from '@/server/errors/route';
import { mfaStatus } from '@/server/services/mfa-service';

export const dynamic = 'force-dynamic';
export const GET = authed(async ({ user }) => mfaStatus(user.id));
