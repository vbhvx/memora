import { authed } from '@/server/errors/route';
import { getAnalytics } from '@/server/services/account-service';

export const dynamic = 'force-dynamic';
export const GET = authed(async ({ user, req }) => {
  const n = Number(req.nextUrl.searchParams.get('days') ?? 30);
  const days = [7, 14, 30, 90].includes(n) ? n : 30;
  return getAnalytics(user.id, days);
});
