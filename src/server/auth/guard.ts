import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { getSessionUser, authenticateToken, AuthUser, SESSION_COOKIE_NAME } from './session';
import { ApiError } from '../errors/api-error';
import { auth, currentUser } from '@clerk/nextjs/server';
import { db } from '@/db/client';
import { users } from '@/db/schema';
import { eq } from 'drizzle-orm';

export const clerkConfigured = () =>
  !!(process.env.CLERK_SECRET_KEY || process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

/** The signed-in Clerk user (auto-provisioned in the users table), or null when Clerk is off or signed out. */
async function clerkAuthUser(): Promise<AuthUser | null> {
  if (!clerkConfigured()) return null;
  try {
    const clerkAuth = await auth();
    if (clerkAuth && clerkAuth.userId) {
      const userId = clerkAuth.userId;
      const existing = await db.query.users.findFirst({
        where: eq(users.id, userId),
      });

      if (existing) {
        if (existing.status !== 'active') return null;
        return { id: existing.id, email: existing.email, name: existing.name, via: 'clerk' };
      }

      // Auto-provision user record for Clerk user (Clerk verified the email already)
      const clerkUser = await currentUser();
      const email = clerkUser?.emailAddresses?.[0]?.emailAddress || `${userId}@clerk.user`;
      const name =
        [clerkUser?.firstName, clerkUser?.lastName].filter(Boolean).join(' ') ||
        clerkUser?.username ||
        'Clerk User';

      await db
        .insert(users)
        .values({
          id: userId,
          email,
          name,
          passwordHash: 'clerk_managed',
          passwordSet: false,
          emailVerifiedAt: new Date(),
        })
        .onConflictDoNothing();

      return { id: userId, email, name, via: 'clerk' };
    }
  } catch {
    // In case Clerk auth is not in a Clerk request context, continue to fallback
  }
  return null;
}

export async function requireAuth(
  req: NextRequest,
  opts: { allowApiKey?: boolean } = {}
): Promise<AuthUser> {
  // 1. Clerk authentication if configured
  const clerk = await clerkAuthUser();
  if (clerk) return clerk;

  // 2. Built-in session (cookie / Bearer token / API key)
  const sessionUser = await getSessionUser(req, opts);
  if (sessionUser) {
    return sessionUser;
  }

  throw ApiError.unauthorized('You must be logged in to perform this action.');
}

/** Same resolution for server components and layouts (reads the request cookies). */
export async function getServerUser(): Promise<AuthUser | null> {
  const clerk = await clerkAuthUser();
  if (clerk) return clerk;
  try {
    const token = cookies().get(SESSION_COOKIE_NAME)?.value;
    return token ? await authenticateToken(token) : null;
  } catch {
    return null;
  }
}
