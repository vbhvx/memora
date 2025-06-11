import { redirect } from 'next/navigation';
import { getServerUser } from '@/server/auth/guard';
import { db } from '@/db/client';
import { users } from '@/db/schema';
import { eq } from 'drizzle-orm';

export const dynamic = 'force-dynamic';

/** Onboarding needs a session; once it is finished the page is no longer reachable. */
export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const user = await getServerUser();
  if (!user) redirect('/login?next=%2Fonboarding');
  const [row] = await db.select({ onboardedAt: users.onboardedAt }).from(users).where(eq(users.id, user.id));
  if (row?.onboardedAt) redirect('/');
  return <>{children}</>;
}
