import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';

const intlMiddleware = createMiddleware(routing);

const PROTECTED_SEGMENTS = new Set([
  'dashboard',
  'onboarding',
  'writing',
  'speaking',
  'practice',
  'tutor',
  'admin',
]);

export default function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const parts = pathname.split('/').filter(Boolean);
  const maybeLocale = parts[0];
  const segment = parts[1];

  if (
    maybeLocale &&
    routing.locales.includes(maybeLocale as 'uz' | 'ru' | 'en') &&
    segment &&
    PROTECTED_SEGMENTS.has(segment)
  ) {
    const hasSessionCookie = Boolean(request.cookies.get('goprep_session')?.value);
    if (!hasSessionCookie) {
      const loginUrl = new URL(`/${maybeLocale}/auth`, request.url);
      loginUrl.searchParams.set('next', pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  return intlMiddleware(request);
}

export const config = {
  matcher: ['/', '/(uz|ru|en)/:path*'],
};
