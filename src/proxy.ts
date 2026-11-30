import i18nConfig from '@/next-i18next.config.js';
import { type NextRequest, NextResponse } from 'next/server';

const PUBLIC_FILE = /\.(.*)$/;

export function proxy(req: NextRequest) {
  if (
    req.nextUrl.pathname.startsWith('/_next') ||
    req.nextUrl.pathname.includes('/api/') ||
    PUBLIC_FILE.test(req.nextUrl.pathname)
  ) {
    return undefined;
  }

  if (req.nextUrl.pathname.startsWith('/pt')) {
    return NextResponse.redirect(
      new URL(req.nextUrl.pathname.replace('/pt', '/pt-PT') + req.nextUrl.search, req.url),
    );
  }

  if (req.nextUrl.locale === 'default') {
    const preferred = req.cookies.get('NEXT_LOCALE')?.value;
    const destination = req.nextUrl.clone();
    destination.locale =
      i18nConfig.i18n?.locales.find((locale) => locale !== 'default' && locale === preferred) ?? 'en';

    // The Home Screen shortcut starts here. Keep its initial navigation on the same URL.
    if (req.nextUrl.pathname === '/balances') {
      return NextResponse.rewrite(destination);
    }
    return NextResponse.redirect(destination);
  }

  return undefined;
}
