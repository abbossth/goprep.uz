'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { LogOut, Menu, Monitor, Moon, Sun, X } from 'lucide-react';
import { buttonClass, cn } from '@goprep/ui';
import { Logo } from '@/components/brand/UstozOwl';
import { apiFetch } from '../lib/api-client';

type ThemePreference = 'light dark' | 'light' | 'dark';

interface AuthMeUser {
  id: string;
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
}

export function Navbar({ locale }: { locale: string }) {
  const t = useTranslations('nav');
  const tl = useTranslations('landing.nav');
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [user, setUser] = useState<AuthMeUser | null>(null);
  const [theme, setTheme] = useState<ThemePreference>('light dark');

  const isLanding = pathname === `/${locale}` || pathname === `/${locale}/`;

  useEffect(() => {
    apiFetch<{ user: AuthMeUser }>('/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => setUser(null));
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    const stored = window.localStorage.getItem('color-scheme');
    if (stored === 'light' || stored === 'dark') setTheme(stored);
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  function cycleTheme() {
    const next: ThemePreference =
      theme === 'light dark' ? 'dark' : theme === 'dark' ? 'light' : 'light dark';
    setTheme(next);
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', next);
    if (next === 'light dark') {
      window.localStorage.removeItem('color-scheme');
      document.documentElement.classList.remove('dark');
    } else {
      window.localStorage.setItem('color-scheme', next);
      document.documentElement.classList.toggle('dark', next === 'dark');
    }
  }

  function switchLocale(nextLocale: string) {
    const segments = pathname.split('/');
    segments[1] = nextLocale;
    router.push(segments.join('/') || `/${nextLocale}`);
  }

  async function handleLogout() {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => undefined);
    setUser(null);
    router.push(`/${locale}`);
  }

  const navItems = isLanding
    ? [
        { href: `/${locale}#features`, label: tl('features') },
        { href: `/${locale}#ustoz`, label: tl('ustoz') },
        { href: `/${locale}#pricing`, label: tl('pricing') },
        { href: `/${locale}#faq`, label: tl('faq') },
      ]
    : [
        { href: `/${locale}/dashboard`, label: t('dashboard') },
        { href: `/${locale}/speaking`, label: t('speaking') },
        { href: `/${locale}/writing`, label: t('writing') },
        { href: `/${locale}/practice`, label: t('practice') },
        { href: `/${locale}/tutor`, label: t('tutor') },
        ...(user?.role === 'ADMIN' ? [{ href: `/${locale}/admin`, label: t('admin') }] : []),
      ];

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;

  return (
    <header
      className={cn(
        'sticky top-0 z-40 transition-[background-color,border-color,box-shadow] duration-300 print:hidden',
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
          {navItems.map((item) => {
            const active = !isLanding && pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'rounded-xl px-3 py-2 text-sm font-semibold transition-colors',
                  active
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white',
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5">
          <div className="hidden rounded-xl bg-slate-100 p-0.5 text-xs sm:flex dark:bg-white/10">
            {(['uz', 'ru', 'en'] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => switchLocale(loc)}
                aria-pressed={locale === loc}
                className={cn(
                  'cursor-pointer rounded-[10px] px-2 py-1 font-bold uppercase transition-colors',
                  locale === loc
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-ink-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                )}
              >
                {loc}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={cycleTheme}
            aria-label={t('toggleTheme')}
            title={t('toggleTheme')}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
          >
            <ThemeIcon className="h-[18px] w-[18px]" />
          </button>

          {user ? (
            <>
              {isLanding ? (
                <Link
                  href={`/${locale}/dashboard`}
                  className={buttonClass('primary', 'sm', 'hidden md:inline-flex')}
                >
                  {t('dashboard')}
                </Link>
              ) : null}
              <button
                type="button"
                onClick={handleLogout}
                aria-label={t('logout')}
                title={t('logout')}
                className="hidden h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 md:inline-flex dark:text-slate-300 dark:hover:bg-white/10"
              >
                <LogOut className="h-[18px] w-[18px]" />
              </button>
            </>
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
            <div className="mt-2 flex gap-1 rounded-xl bg-slate-100 p-1 sm:hidden dark:bg-white/10">
              {(['uz', 'ru', 'en'] as const).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => switchLocale(loc)}
                  className={cn(
                    'flex-1 cursor-pointer rounded-lg py-1.5 text-xs font-bold uppercase',
                    locale === loc
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-ink-700 dark:text-white'
                      : 'text-slate-500',
                  )}
                >
                  {loc}
                </button>
              ))}
            </div>
            {user ? (
              <button
                type="button"
                onClick={() => void handleLogout()}
                className={buttonClass('outline', 'md', 'mt-2 w-full')}
              >
                <LogOut className="h-4 w-4" />
                {t('logout')}
              </button>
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
