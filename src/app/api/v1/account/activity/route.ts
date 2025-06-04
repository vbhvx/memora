import { authed } from '@/server/errors/route';
import { listActivity } from '@/server/services/account-service';

export const dynamic = 'force-dynamic';
export const GET = authed(async ({ user }) => ({ events: await listActivity(user.id) }));
