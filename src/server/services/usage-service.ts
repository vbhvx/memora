import { and, count, eq, gte, gt, isNull, or } from 'drizzle-orm';
import { db } from '@/db/client';
import { aiProcessingJobs, apiKeys, noteShares, notes, users } from '@/db/schema';
import { ApiError } from '../errors/api-error';
import { LIMIT_LABEL, LimitKey, PLANS, PlanKey, planOf, withinLimit } from '@/lib/plans';

const monthStart = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
};

async function n<T>(q: Promise<Array<{ c: number }>>): Promise<number> {
  return (await q)[0]?.c ?? 0;
}

export async function usageOf(userId: string): Promise<Record<LimitKey, number>> {
  const [noteCount, aiRuns, shares, keys] = await Promise.all([
    n(db.select({ c: count() }).from(notes).where(and(eq(notes.ownerId, userId), isNull(notes.deletedAt)))),
    n(
      db
        .select({ c: count() })
        .from(aiProcessingJobs)
        .where(and(eq(aiProcessingJobs.userId, userId), gte(aiProcessingJobs.createdAt, monthStart())))
    ),
    n(
      db
        .select({ c: count() })
        .from(noteShares)
        .where(
          and(
            eq(noteShares.createdBy, userId),
            isNull(noteShares.revokedAt),
            or(isNull(noteShares.expiresAt), gt(noteShares.expiresAt, new Date()))
          )
        )
    ),
    n(db.select({ c: count() }).from(apiKeys).where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))),
  ]);
  return { notes: noteCount, aiRuns, shares, apiKeys: keys };
}

export async function planKeyOf(userId: string): Promise<PlanKey> {
  const [u] = await db.select({ plan: users.plan }).from(users).where(eq(users.id, userId)).limit(1);
  return planOf(u?.plan ?? 'free').key;
}

/** Limits are usage limits only: the call is refused with PLAN_LIMIT, nothing else is gated by plan. */
export async function assertWithinLimit(userId: string, key: LimitKey) {
  const plan = await planKeyOf(userId);
  const usage = await usageOf(userId);
  if (!withinLimit(plan, key, usage[key])) {
    throw ApiError.of(
      'PLAN_LIMIT',
      `Your ${PLANS[plan].name} plan allows ${PLANS[plan].limits[key]} ${LIMIT_LABEL[key]}. Upgrade in Billing to add more.`,
      403
    );
  }
}
