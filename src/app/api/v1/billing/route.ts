import { authed } from '@/server/errors/route';
import { getBilling } from '@/server/services/billing-service';

export const dynamic = 'force-dynamic';
export const GET = authed(async ({ user }) => getBilling(user.id));
