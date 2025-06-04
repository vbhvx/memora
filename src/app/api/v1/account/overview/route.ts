import { authed } from '@/server/errors/route';
import { getOverview } from '@/server/services/account-service';

export const dynamic = 'force-dynamic';
export const GET = authed(async ({ user }) => getOverview(user.id));
