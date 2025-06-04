import { NextResponse } from 'next/server';
import { enabledProviders } from '@/server/services/oauth-service';

export const dynamic = 'force-dynamic';

/** Which OAuth buttons the login page shows: only providers whose credentials are configured. */
export async function GET() {
  return NextResponse.json({ providers: enabledProviders() });
}
