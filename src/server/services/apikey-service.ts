import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '@/db/client';
import { apiKeys } from '@/db/schema';
import { ApiError } from '../errors/api-error';
import { API_KEY_PREFIX } from '../auth/session';
import { hashToken, newId, randomToken } from '../security/crypto';
import { assertWithinLimit } from './usage-service';
import { recordActivity } from './events';
import { requireVerifiedEmail } from './identity-service';

export async function listApiKeys(userId: string) {
  const keys = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
    .orderBy(desc(apiKeys.createdAt));
  return keys.map((k) => ({
    id: k.id,
    name: k.name,
    prefix: k.prefix,
    lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
    createdAt: k.createdAt.toISOString(),
  }));
}

/** Creating a key needs a verified email. The plaintext key is returned once and only its hash is kept. */
export async function createApiKey(userId: string, name: string) {
  await requireVerifiedEmail(userId, 'create API keys');
  await assertWithinLimit(userId, 'apiKeys');
  const raw = `${API_KEY_PREFIX}${randomToken(24)}`;
  const [key] = await db
    .insert(apiKeys)
    .values({ id: newId('key'), userId, name, prefix: raw.slice(0, 10), keyHash: hashToken(raw) })
    .returning();
  await recordActivity(userId, 'apikey.created', name);
  return { id: key.id, name: key.name, prefix: key.prefix, key: raw };
}

export async function revokeApiKey(userId: string, id: string) {
  const rows = await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, id), eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
    .returning({ id: apiKeys.id });
  if (rows.length !== 1) throw ApiError.notFound('API key not found.');
  await recordActivity(userId, 'apikey.revoked');
}
