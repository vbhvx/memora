import { authed } from '@/server/errors/route';
import { createApiKeySchema } from '@/server/validation/schemas';
import { createApiKey, listApiKeys } from '@/server/services/apikey-service';

export const dynamic = 'force-dynamic';
export const GET = authed(async ({ user }) => ({ keys: await listApiKeys(user.id) }));
export const POST = authed(async ({ user, body }) => {
  const { name } = createApiKeySchema.parse(body);
  return { key: await createApiKey(user.id, name) };
});
