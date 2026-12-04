'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Menu, Moon, Sun, Monitor, X } from 'lucide-react';
import { apiFetch } from '../lib/api-client';

type ThemePreference = 'light dark' | 'light' | 'dark';

interface AuthMeUser {
  id: string;
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
}

export function Navbar({ locale }: { locale: string }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<AuthMeUser | null>(null);
  const [theme, setTheme] = useState<ThemePreference>('light dark');

  useEffect(() => {
    apiFetch<{ user: AuthMeUser }>('/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => setUser(null));

    const stored = window.localStorage.getItem('color-scheme') as ThemePreference | null;
    if (stored === 'light' || stored === 'dark') {
      setTheme(stored);
    }
  }, [pathname]);

  function cycleTheme() {
    const next: ThemePreference =
      theme === 'light dark' ? 'dark' : theme === 'dark' ? 'light' : 'light dark';
    setTheme(next);
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', next);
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
    if (segments.length > 1) {
      segments[1] = nextLocale;
      router.push(segments.join('/'));
    } else {
      router.push(`/${nextLocale}`);
    }
  }

  async function handleLogout() {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => undefined);
    setUser(null);
    router.push(`/${locale}`);
  }

  const navItems = [
    { href: `/${locale}/dashboard`, label: t('dashboard') },
    { href: `/${locale}/writing`, label: t('writing') },
    { href: `/${locale}/speaking`, label: t('speaking') },
    { href: `/${locale}/practice`, label: t('practice') },
    { href: `/${locale}/tutor`, label: t('tutor') },
    ...(user?.role === 'ADMIN' ? [{ href: `/${locale}/admin`, label: t('admin') }] : []),
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md print:hidden dark:border-slate-800 dark:bg-slate-950/85">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        <Link
          href={`/${locale}`}
          className="flex items-center gap-2 text-lg font-bold tracking-tight text-teal-600 dark:text-teal-400"
        >
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-teal-600 text-sm font-extrabold text-white dark:bg-teal-500 dark:text-slate-950">
            GP
          </span>
          <span>GoPrep.uz</span>
        </Link>

        <nav className="hidden items-center gap-5 md:flex" aria-label="Primary">
          {navItems.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`text-sm font-medium transition-colors ${
                  active
                    ? 'text-teal-600 dark:text-teal-400'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 p-0.5 text-xs dark:border-slate-800">
            {(['uz', 'ru', 'en'] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => switchLocale(loc)}
                className={`rounded-md px-2 py-1 font-semibold uppercase cursor-pointer ${
                  locale === loc
                    ? 'bg-teal-600 text-white dark:bg-teal-500 dark:text-slate-950'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                {loc}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={cycleTheme}
            aria-label={t('toggleTheme')}
            title={`Theme: ${theme}`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            {theme === 'dark' ? (
              <Moon className="h-4 w-4" />
            ) : theme === 'light' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Monitor className="h-4 w-4" />
            )}
          </button>

          {user ? (
            <button
              type="button"
              onClick={handleLogout}
              className="hidden rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 md:inline-flex dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer"
            >
              {t('logout')}
            </button>
          ) : (
            <Link
              href={`/${locale}/auth`}
              className="hidden rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700 md:inline-flex dark:bg-teal-500 dark:text-slate-950"
            >
              {t('login')}
            </Link>
          )}

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={t('toggleMenu')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 md:hidden dark:border-slate-800"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden dark:border-slate-800 dark:bg-slate-950">
          <div className="flex flex-col gap-2">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {item.label}
              </Link>
            ))}
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  void handleLogout();
                }}
                className="mt-1 rounded-xl border border-slate-300 px-3 py-2 text-center text-sm font-semibold dark:border-slate-700"
              >
                {t('logout')}
              </button>
            ) : (
              <Link
                href={`/${locale}/auth`}
                onClick={() => setOpen(false)}
                className="mt-1 rounded-xl bg-teal-600 px-3 py-2.5 text-center text-sm font-semibold text-white"
              >
                {t('login')}
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
