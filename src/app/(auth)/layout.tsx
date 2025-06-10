import { redirect } from 'next/navigation';
import { getServerUser } from '@/server/auth/guard';

export const dynamic = 'force-dynamic';

/** Rule: a signed-in user who opens login, signup or password pages is sent on to the dashboard. */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getServerUser()) redirect('/');
  return <>{children}</>;
}
