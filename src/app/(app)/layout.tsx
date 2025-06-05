import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { getServerUser, clerkConfigured } from '@/server/auth/guard';
import { db } from '@/db/client';
import { users } from '@/db/schema';
import { eq } from 'drizzle-orm';

export const dynamic = 'force-dynamic';

/**
 * Gate for every signed-in page. Logged out goes to login (and comes back afterwards); unfinished
 * onboarding sends every page to /onboarding.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getServerUser();
  if (!user) {
    const path = headers().get('x-pathname') || '/';
    const base = clerkConfigured() && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ? '/sign-in' : '/login';
    redirect(path === '/' ? base : `${base}?next=${encodeURIComponent(path)}`);
  }
  const [row] = await db.select({ onboardedAt: users.onboardedAt }).from(users).where(eq(users.id, user.id));
  if (!row?.onboardedAt) redirect('/onboarding');
  return <>{children}</>;
}
