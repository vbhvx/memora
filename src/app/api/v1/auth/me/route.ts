import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/server/auth/guard';
import { formatErrorResponse } from '@/server/errors/api-error';
import { db } from '@/db/client';
import { users } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { updateProfileSchema } from '@/server/validation/schemas';
import { ensureNotebook } from '@/server/services/account-service';
import { recordActivity } from '@/server/services/events';

export const dynamic = 'force-dynamic';

const profileColumns = {
  id: true,
  email: true,
  name: true,
  createdAt: true,
  onboardedAt: true,
  onboardingStep: true,
  preferences: true,
  emailVerifiedAt: true,
  plan: true,
  passwordSet: true,
  totpEnabledAt: true,
  emailOtpEnabled: true,
} as const;

function shape(u: any) {
  if (!u) return u;
  const { totpEnabledAt, ...rest } = u;
  return { ...rest, totpEnabled: !!totpEnabledAt };
}

export async function GET(req: NextRequest) {
  try {
    const authUser = await requireAuth(req);
    const user = await db.query.users.findFirst({
      where: eq(users.id, authUser.id),
      columns: profileColumns,
    });

    return NextResponse.json({ user: shape(user) });
  } catch (err) {
    return formatErrorResponse(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const authUser = await requireAuth(req);
    const input = updateProfileSchema.parse(await req.json());
    const current = await db.query.users.findFirst({
      where: eq(users.id, authUser.id),
      columns: { preferences: true, onboardedAt: true, onboardingStep: true },
    });

    if (input.firstNotebook) await ensureNotebook(authUser.id, input.firstNotebook);

    const finishing = input.onboarded && !current?.onboardedAt;
    const [user] = await db
      .update(users)
      .set({
        ...(input.name ? { name: input.name } : {}),
        ...(input.preferences
          ? { preferences: { ...(current?.preferences ?? {}), ...input.preferences } }
          : {}),
        // Progress only moves forward.
        ...(input.onboardingStep !== undefined && input.onboardingStep > (current?.onboardingStep ?? 0)
          ? { onboardingStep: input.onboardingStep }
          : {}),
        ...(finishing ? { onboardedAt: new Date(), onboardingStep: 4 } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, authUser.id))
      .returning({
        id: users.id,
        email: users.email,
        name: users.name,
        createdAt: users.createdAt,
        onboardedAt: users.onboardedAt,
        onboardingStep: users.onboardingStep,
        preferences: users.preferences,
        emailVerifiedAt: users.emailVerifiedAt,
        plan: users.plan,
        passwordSet: users.passwordSet,
        totpEnabledAt: users.totpEnabledAt,
        emailOtpEnabled: users.emailOtpEnabled,
      });

    if (finishing) await recordActivity(authUser.id, 'onboarding.finished');
    return NextResponse.json({ user: shape(user) });
  } catch (err) {
    return formatErrorResponse(err);
  }
}
