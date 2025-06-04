import { authed } from '@/server/errors/route';
import { listSessions } from '@/server/services/identity-service';

export const dynamic = 'force-dynamic';
export const GET = authed(async ({ user }) => ({ sessions: await listSessions(user.id, user.sid) }));
