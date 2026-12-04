'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { buttonClass, cn } from '@goprep/ui';
import { Logo } from '@/components/brand/UstozOwl';
import { LocaleSwitch, ThemeToggle } from '@/components/preferences';
import { apiFetch } from '../lib/api-client';

/** Top bar for public pages (landing, sign-in, onboarding). The app itself uses AppShell. */
export function Navbar({ locale }: { locale: string }) {
  const t = useTranslations('nav');
  const tl = useTranslations('landing.nav');
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  const isLanding = pathname === `/${locale}` || pathname === `/${locale}/`;

  useEffect(() => {
    apiFetch('/auth/me')
      .then(() => setSignedIn(true))
      .catch(() => setSignedIn(false));
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const navItems = [
    { href: `/${locale}#features`, label: tl('features') },
    { href: `/${locale}#ustoz`, label: tl('ustoz') },
    { href: `/${locale}#pricing`, label: tl('pricing') },
    { href: `/${locale}#faq`, label: tl('faq') },
  ];

  return (
    <header
      className={cn(
        'sticky top-0 z-40 transition-[background-color,border-color] duration-300 print:hidden',
        scrolled || open || !isLanding
          ? 'border-b border-slate-200/70 bg-white/80 backdrop-blur-xl dark:border-white/[0.07] dark:bg-ink-900/80'
          : 'border-b border-transparent bg-transparent',
      )}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <Link href={`/${locale}`} aria-label="GoPrep.uz" className="shrink-0">
          <Logo />
        </Link>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1.5">
          <LocaleSwitch locale={locale} className="hidden sm:flex" />
          <ThemeToggle />
          {signedIn ? (
            <Link
              href={`/${locale}/dashboard`}
              className={buttonClass('primary', 'sm', 'hidden md:inline-flex')}
            >
              {t('dashboard')}
            </Link>
          ) : (
            <>
              <Link
                href={`/${locale}/auth`}
                className={buttonClass('ghost', 'sm', 'hidden md:inline-flex')}
              >
                {t('login')}
              </Link>
              <Link
                href={`/${locale}/auth`}
                className={buttonClass('primary', 'sm', 'hidden md:inline-flex')}
              >
                {tl('start')}
              </Link>
            </>
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={t('toggleMenu')}
            aria-expanded={open}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 lg:hidden dark:text-slate-200 dark:hover:bg-white/10"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-slate-200/70 px-4 pb-5 pt-3 lg:hidden dark:border-white/[0.07]">
          <div className="flex flex-col gap-1">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-2.5 text-[15px] font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10"
              >
                {item.label}
              </Link>
            ))}
            <LocaleSwitch locale={locale} className="mt-2 sm:hidden" placement="up" />
            {signedIn ? (
              <Link href={`/${locale}/dashboard`} className={buttonClass('primary', 'md', 'mt-2')}>
                {t('dashboard')}
              </Link>
            ) : (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Link href={`/${locale}/auth`} className={buttonClass('outline', 'md')}>
                  {t('login')}
                </Link>
                <Link href={`/${locale}/auth`} className={buttonClass('primary', 'md')}>
                  {tl('start')}
                </Link>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}
