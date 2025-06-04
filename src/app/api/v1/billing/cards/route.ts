import { authed } from '@/server/errors/route';
import { addCardSchema } from '@/server/validation/schemas';
import { addCard } from '@/server/services/billing-service';

export const POST = authed(async ({ user, body }) => ({ card: await addCard(user.id, addCardSchema.parse(body)) }));
