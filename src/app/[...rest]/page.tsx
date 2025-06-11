import { redirect } from 'next/navigation';
import { getServerUser } from '@/server/auth/guard';

export const dynamic = 'force-dynamic';

/** Rule: an unknown address goes to the dashboard (logged in) or login (logged out). Unknown /api paths 404 in api/[...rest]. */
export default async function UnknownRoute() {
  redirect((await getServerUser()) ? '/' : '/login');
}
