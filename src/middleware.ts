import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { clerkMiddleware } from '@clerk/nextjs/server';

const clerkEnabled =
  !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && !!process.env.CLERK_SECRET_KEY;

// Kept as a literal: importing session.ts would pull bcrypt/jose into the middleware bundle.
const LEGACY_SESSION_COOKIE = 'memora_session';
const LANDING_PATH = '/landing/index.html';

// Pages that need a signed-in user. The real checks (session row, status, onboarding) run in the layouts,
// which can reach the database; the edge only does the cheap cookie test so logged-out visitors bounce early.
const PROTECTED = [
  '/notes', '/tasks', '/search', '/trash', '/settings', '/onboarding', '/security', '/billing',
  '/help', '/messages', '/notifications', '/profile', '/analytics', '/templates',
];
const isProtected = (path: string) => PROTECTED.some((p) => path === p || path.startsWith(`${p}/`));

const showLanding = (req: NextRequest) => new URL(LANDING_PATH, req.url);

/**
 * CSRF defence on top of SameSite=Lax cookies: a state-changing API call from another origin is refused.
 * Calls that carry an explicit Bearer token (API keys, scripts) are exempt: they never ride on cookies.
 */
function csrfBlock(req: NextRequest): NextResponse | null {
  const { pathname } = req.nextUrl;
  if (!pathname.startsWith('/api/') || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return null;
  const origin = req.headers.get('origin');
  const usesBearer = req.headers.get('authorization')?.startsWith('Bearer ');
  if (origin && !usesBearer) {
    let host = '';
    try {
      host = new URL(origin).host;
    } catch {
      /* malformed origin is refused below */
    }
    if (host !== req.headers.get('host')) {
      return NextResponse.json(
        { error: { code: 'FORBIDDEN', message: 'Cross-site request refused.' } },
        { status: 403 }
      );
    }
  }
  return null;
}

/** Layouts read the requested path from this header (to build the login `next` link). */
function withPath(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.set('x-pathname', req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.next({ request: { headers } });
}

// Clerk only parses the session here (so auth() works in route handlers).
// Access control stays in requireAuth and the (app) layout, which also accept the built-in session.
// Signed-out visitors get the static landing page at "/".
const clerk = clerkMiddleware(async (auth, req) => {
  const blocked = csrfBlock(req);
  if (blocked) return blocked;
  if (req.nextUrl.pathname !== '/') return;
  const { userId } = await auth();
  if (!userId && !req.cookies.get(LEGACY_SESSION_COOKIE)) {
    return NextResponse.rewrite(showLanding(req));
  }
});

export default function middleware(request: NextRequest, event: Parameters<typeof clerk>[1]) {
  if (clerkEnabled) return clerk(request, event);

  const blocked = csrfBlock(request);
  if (blocked) return blocked;

  const { pathname, search } = request.nextUrl;
  const signedIn = !!request.cookies.get(LEGACY_SESSION_COOKIE);
  if (pathname === '/' && !signedIn) return NextResponse.rewrite(showLanding(request));
  // The landing page links to the Clerk routes; without Clerk keys they map to the built-in forms.
  if (pathname === '/sign-in') return NextResponse.redirect(new URL(`/login${search}`, request.url));
  if (pathname === '/sign-up') return NextResponse.redirect(new URL(`/register${search}`, request.url));
  if (isProtected(pathname) && !signedIn) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return withPath(request);
}

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
};
