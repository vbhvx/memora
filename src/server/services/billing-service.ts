import { and, asc, desc, eq, ne } from 'drizzle-orm';
import { db } from '@/db/client';
import { invoices, paymentCards, subscriptions, users } from '@/db/schema';
import { ApiError } from '../errors/api-error';
import { LimitKey, PLANS, PLAN_ORDER, PlanKey, formatPrice, planOf } from '@/lib/plans';
import { newId } from '../security/crypto';
import { notify, recordActivity } from './events';
import { usageOf } from './usage-service';

/**
 * Billing is simulated. No payment provider is called and no money moves; "cards" keep only a brand, the last
 * four digits and an expiry, and "invoices" are records of what a real charge would have been.
 */

const PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

export async function ensureSubscription(userId: string) {
  await db
    .insert(subscriptions)
    .values({ userId, plan: 'free', currentPeriodEnd: new Date(Date.now() + PERIOD_MS) })
    .onConflictDoNothing();
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  return sub;
}

export function detectBrand(digits: string): string {
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Card';
}

export function luhnValid(digits: string): boolean {
  if (!/^\d{12,19}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

async function setPlan(userId: string, plan: PlanKey) {
  const periodEnd = new Date(Date.now() + PERIOD_MS);
  await db.update(users).set({ plan, updatedAt: new Date() }).where(eq(users.id, userId));
  await db
    .insert(subscriptions)
    .values({ userId, plan, currentPeriodEnd: periodEnd })
    .onConflictDoUpdate({
      target: subscriptions.userId,
      set: { plan, cancelAtPeriodEnd: false, currentPeriodEnd: periodEnd },
    });
}

/** A cancelled subscription drops to Free when its period ends. Applied lazily whenever billing is read. */
async function settle(userId: string) {
  const sub = await ensureSubscription(userId);
  if (sub.cancelAtPeriodEnd && sub.currentPeriodEnd <= new Date()) {
    await setPlan(userId, 'free');
    await recordActivity(userId, 'billing.plan_ended', 'Subscription ended; moved to Free');
  }
}

export async function getBilling(userId: string) {
  await settle(userId);
  const [user] = await db.select({ plan: users.plan }).from(users).where(eq(users.id, userId));
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  const cards = await db.select().from(paymentCards).where(eq(paymentCards.userId, userId)).orderBy(asc(paymentCards.createdAt));
  const inv = await db.select().from(invoices).where(eq(invoices.userId, userId)).orderBy(desc(invoices.issuedAt)).limit(50);
  return {
    plan: planOf(user.plan).key,
    subscription: { cancelAtPeriodEnd: sub.cancelAtPeriodEnd, currentPeriodEnd: sub.currentPeriodEnd.toISOString() },
    cards,
    invoices: inv.map((i) => ({ ...i, issuedAt: i.issuedAt.toISOString() })),
    usage: await usageOf(userId),
  };
}

async function nextInvoiceNumber(): Promise<string> {
  return `SIM-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export async function changePlan(userId: string, target: PlanKey, opts: { simulatedCardIfMissing?: boolean } = {}) {
  await settle(userId);
  const [user] = await db.select({ plan: users.plan }).from(users).where(eq(users.id, userId));
  const current = planOf(user.plan).key;
  if (current === target) throw ApiError.conflict(`You are already on the ${PLANS[target].name} plan.`);

  const isDowngrade = PLAN_ORDER.indexOf(target) < PLAN_ORDER.indexOf(current);
  if (isDowngrade) {
    const usage = await usageOf(userId);
    for (const key of Object.keys(PLANS[target].limits) as LimitKey[]) {
      const max = PLANS[target].limits[key];
      // Monthly AI usage is not a reason to refuse a downgrade; counts of things that exist now are.
      if (key !== 'aiRuns' && max !== null && usage[key] > max) {
        throw ApiError.of(
          'PLAN_LIMIT',
          `Remove ${usage[key] - max} of your ${key === 'apiKeys' ? 'API keys' : key === 'shares' ? 'share links' : key} before moving to ${PLANS[target].name} (limit ${max}).`,
          409
        );
      }
    }
  }

  const price = PLANS[target].priceCents;
  if (price > 0) {
    let [card] = await db.select().from(paymentCards).where(and(eq(paymentCards.userId, userId), eq(paymentCards.isDefault, true)));
    if (!card && opts.simulatedCardIfMissing) {
      [card] = await db
        .insert(paymentCards)
        .values({ id: newId('card'), userId, brand: 'Visa', last4: '4242', expMonth: 12, expYear: new Date().getFullYear() + 3, isDefault: true })
        .returning();
    }
    if (!card) throw ApiError.of('NO_CARD', 'Add a payment card before choosing a paid plan.', 402);
    await db.insert(invoices).values({
      id: newId('inv'),
      userId,
      number: await nextInvoiceNumber(),
      plan: target,
      amountCents: price,
      description: `${PLANS[target].name} plan, simulated charge to ${card.brand} ending ${card.last4}`,
    });
  }
  await setPlan(userId, target);
  await recordActivity(userId, 'billing.plan_changed', `${PLANS[current].name} to ${PLANS[target].name}`);
  await notify(userId, 'Plan updated', `You are now on the ${PLANS[target].name} plan (${formatPrice(price)}/month, simulated).`, '/billing');
}

export async function cancelSubscription(userId: string) {
  await settle(userId);
  const [user] = await db.select({ plan: users.plan }).from(users).where(eq(users.id, userId));
  if (user.plan === 'free') throw ApiError.conflict('The Free plan has nothing to cancel.');
  await db.update(subscriptions).set({ cancelAtPeriodEnd: true }).where(eq(subscriptions.userId, userId));
  await recordActivity(userId, 'billing.cancelled', 'Ends at period end');
}

export async function resumeSubscription(userId: string) {
  await settle(userId);
  const sub = await ensureSubscription(userId);
  if (!sub.cancelAtPeriodEnd) throw ApiError.conflict('Nothing to resume.');
  await db.update(subscriptions).set({ cancelAtPeriodEnd: false }).where(eq(subscriptions.userId, userId));
  await recordActivity(userId, 'billing.resumed');
}

export async function addCard(userId: string, input: { number: string; expMonth: number; expYear: number }) {
  const digits = input.number.replace(/[\s-]/g, '');
  if (!luhnValid(digits)) throw ApiError.of('INVALID_CARD', 'That card number is not valid.', 422);
  const now = new Date();
  if (input.expYear < now.getFullYear() || (input.expYear === now.getFullYear() && input.expMonth < now.getMonth() + 1)) {
    throw ApiError.of('INVALID_CARD', 'That card has expired.', 422);
  }
  const existing = await db.select({ id: paymentCards.id }).from(paymentCards).where(eq(paymentCards.userId, userId));
  const [card] = await db
    .insert(paymentCards)
    .values({
      id: newId('card'),
      userId,
      brand: detectBrand(digits),
      last4: digits.slice(-4),
      expMonth: input.expMonth,
      expYear: input.expYear,
      isDefault: existing.length === 0,
    })
    .returning();
  return card; // the full number is never stored
}

export async function setDefaultCard(userId: string, cardId: string) {
  const [card] = await db.select().from(paymentCards).where(and(eq(paymentCards.id, cardId), eq(paymentCards.userId, userId)));
  if (!card) throw ApiError.notFound('Card not found.');
  await db.update(paymentCards).set({ isDefault: false }).where(eq(paymentCards.userId, userId));
  await db.update(paymentCards).set({ isDefault: true }).where(eq(paymentCards.id, cardId));
}

export async function removeCard(userId: string, cardId: string) {
  const [card] = await db.select().from(paymentCards).where(and(eq(paymentCards.id, cardId), eq(paymentCards.userId, userId)));
  if (!card) throw ApiError.notFound('Card not found.');
  const [user] = await db.select({ plan: users.plan }).from(users).where(eq(users.id, userId));
  const others = await db.select({ id: paymentCards.id }).from(paymentCards).where(and(eq(paymentCards.userId, userId), ne(paymentCards.id, cardId)));
  if (user.plan !== 'free' && others.length === 0) {
    throw ApiError.conflict('Cancel or change your paid plan before removing your only card.');
  }
  await db.delete(paymentCards).where(eq(paymentCards.id, cardId));
  if (card.isDefault) {
    const [next] = await db.select().from(paymentCards).where(eq(paymentCards.userId, userId)).orderBy(asc(paymentCards.createdAt)).limit(1);
    if (next) await db.update(paymentCards).set({ isDefault: true }).where(eq(paymentCards.id, next.id));
  }
}
