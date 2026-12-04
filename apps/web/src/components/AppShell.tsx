'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type ComponentType } from 'react';
import {
  BookOpenCheck,
  Flame,
  Gamepad2,
  Home,
  Languages,
  LogOut,
  Menu,
  Mic,
  PenLine,
  ShieldCheck,
  X,
} from 'lucide-react';
import { buttonClass, cn } from '@goprep/ui';
import { effectiveStreak, levelForXp } from '@goprep/shared/progress';
import { Logo, UstozOwl } from '@/components/brand/UstozOwl';
import { LocaleSwitch, ThemeToggle } from '@/components/preferences';
import { apiFetch } from '@/lib/api-client';

interface ShellUser {
  name: string;
  email: string;
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
  profile: { xp?: number; streakDays?: number; lastActiveAt?: string | null } | null;
}

type NavKey = 'home' | 'ustoz' | 'speaking' | 'writing' | 'practice' | 'vocab' | 'games' | 'admin';

interface NavItem {
  key: NavKey;
  href: string | null;
  icon: ComponentType<{ className?: string }>;
  badge?: 'new' | 'soon';
}

function OwlIcon({ className }: { className?: string }) {
  return (
    <span className={cn('inline-grid place-items-center', className)}>
      <UstozOwl size={22} />
    </span>
  );
}

export function AppShell({ locale, children }: { locale: string; children: React.ReactNode }) {
  const t = useTranslations('app');
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<ShellUser | null>(null);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    apiFetch<{ user: ShellUser }>('/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => router.replace(`/${locale}/auth?next=${encodeURIComponent(pathname)}`));
    setDrawer(false);
  }, [pathname, locale, router]);

  const base = `/${locale}`;
  const items: NavItem[] = [
    { key: 'home', href: `${base}/dashboard`, icon: Home },
    { key: 'ustoz', href: `${base}/tutor`, icon: OwlIcon, badge: 'new' },
    { key: 'speaking', href: `${base}/speaking`, icon: Mic },
    { key: 'writing', href: `${base}/writing`, icon: PenLine },
    { key: 'practice', href: `${base}/practice`, icon: BookOpenCheck },
    { key: 'vocab', href: null, icon: Languages, badge: 'soon' },
    { key: 'games', href: null, icon: Gamepad2, badge: 'soon' },
    ...(user?.role === 'ADMIN'
      ? [{ key: 'admin' as const, href: `${base}/admin`, icon: ShieldCheck }]
      : []),
  ];

  const isActive = (href: string | null) => Boolean(href && pathname.startsWith(href));

  async function logout() {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => undefined);
    router.push(base);
  }

  const xp = user?.profile?.xp ?? 0;
  const level = levelForXp(xp);
  const streak = effectiveStreak(
    {
      streakDays: user?.profile?.streakDays ?? 0,
      lastActiveAt: user?.profile?.lastActiveAt ? new Date(user.profile.lastActiveAt) : null,
    },
    new Date(),
  );

  const navList = (
    <nav className="flex flex-col gap-1" aria-label={t('nav.menu')}>
      {items.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.href);
        const content = (
          <>
            <Icon
              className={cn('h-5 w-5 shrink-0', active ? 'text-brand-600 dark:text-brand-300' : '')}
            />
            <span className="flex-1">{t(`nav.${item.key}`)}</span>
            {item.badge === 'new' ? (
              <span className="rounded-full bg-accent-400 px-2 py-0.5 text-[10px] font-extrabold uppercase text-ink-900">
                {t('nav.new')}
              </span>
            ) : item.badge === 'soon' ? (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-white/10 dark:text-slate-400">
                {t('nav.soon')}
              </span>
            ) : null}
          </>
        );
        const cls = cn(
          'flex items-center gap-3 rounded-2xl px-3 py-2.5 text-[15px] font-semibold transition-colors',
          active
            ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-white'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white',
          !item.href && 'pointer-events-none opacity-60',
        );
        return item.href ? (
          <Link
            key={item.key}
            href={item.href}
            className={cls}
            aria-current={active ? 'page' : undefined}
          >
            {content}
          </Link>
        ) : (
          <span key={item.key} className={cls} aria-disabled="true">
            {content}
          </span>
        );
      })}
    </nav>
  );

  const statsCard = (
    <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 dark:border-white/[0.07] dark:bg-ink-800">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-accent-600 dark:text-accent-300">
          <Flame
            className={cn(
              'h-5 w-5',
              streak > 0 ? 'fill-accent-400 text-accent-500' : 'text-slate-300',
            )}
          />
          {t('sidebar.streak', { count: streak })}
        </span>
        <span className="text-xs font-bold text-slate-500 dark:text-slate-400">{xp} XP</span>
      </div>
      <div>
        <div className="mb-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
          {t('sidebar.level', { level: level.level })}
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
          <div
            className="h-full rounded-full bg-brand-500 transition-[width] duration-700"
            style={{ width: `${Math.round(level.progress * 100)}%` }}
          />
        </div>
      </div>
    </div>
  );

  const userRow = (
    <div className="flex items-center gap-3 rounded-2xl px-2 py-2">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 text-sm font-extrabold text-white">
        {(user?.name ?? '?').trim().charAt(0).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
          {user?.name ?? '…'}
        </p>
        <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user?.email ?? ''}</p>
      </div>
      <button
        type="button"
        onClick={() => void logout()}
        aria-label={t('nav.logout')}
        title={t('nav.logout')}
        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/10 dark:hover:text-white"
      >
        <LogOut className="h-[18px] w-[18px]" />
      </button>
    </div>
  );

  const mobileTabs: NavItem[] = [items[0]!, items[2]!, items[1]!, items[3]!, items[4]!];

  return (
    <div className="flex min-h-dvh flex-1">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[17rem] flex-col gap-5 border-r border-slate-200/80 bg-white/70 px-4 py-5 backdrop-blur-xl lg:flex dark:border-white/[0.07] dark:bg-ink-900/70">
        <Link href={`${base}/dashboard`} className="px-2" aria-label="GoPrep.uz">
          <Logo />
        </Link>
        <div className="flex-1 overflow-y-auto">{navList}</div>
        {statsCard}
        <div className="flex items-center justify-between gap-2 px-1">
          <LocaleSwitch locale={locale} className="flex-1" />
          <ThemeToggle />
        </div>
        {userRow}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:pl-[17rem]">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200/70 bg-white/80 px-4 backdrop-blur-xl lg:hidden dark:border-white/[0.07] dark:bg-ink-900/80">
          <Link href={`${base}/dashboard`} aria-label="GoPrep.uz">
            <Logo />
          </Link>
          <div className="flex items-center gap-1">
            <span className="inline-flex items-center gap-1 rounded-full bg-accent-50 px-2.5 py-1 text-xs font-extrabold text-accent-700 dark:bg-accent-400/15 dark:text-accent-200">
              <Flame className="h-4 w-4 fill-accent-400 text-accent-500" />
              {streak}
            </span>
            <button
              type="button"
              onClick={() => setDrawer(true)}
              aria-label={t('nav.menu')}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 sm:pt-8 lg:px-8 lg:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile bottom tabs */}
      <nav
        aria-label={t('nav.menu')}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/90 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden dark:border-white/[0.07] dark:bg-ink-900/90"
      >
        <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center">
          {mobileTabs.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            if (item.key === 'ustoz') {
              return (
                <Link
                  key={item.key}
                  href={item.href!}
                  aria-label={t('nav.ustoz')}
                  className="mx-auto -mt-7 grid h-14 w-14 place-items-center rounded-full bg-brand-600 shadow-lg shadow-brand-900/30 ring-4 ring-white dark:ring-ink-900"
                >
                  <UstozOwl size={40} mood={active ? 'talking' : 'idle'} />
                </Link>
              );
            }
            return (
              <Link
                key={item.key}
                href={item.href!}
                className={cn(
                  'flex flex-col items-center gap-0.5 text-[11px] font-semibold',
                  active
                    ? 'text-brand-600 dark:text-brand-300'
                    : 'text-slate-500 dark:text-slate-400',
                )}
              >
                <Icon className="h-5 w-5" />
                <span className="max-w-full truncate px-1">
                  {item.key === 'practice' ? 'R & L' : t(`nav.${item.key}`)}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Mobile drawer */}
      {drawer ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="Close"
            onClick={() => setDrawer(false)}
            className="absolute inset-0 cursor-default bg-ink-900/50 backdrop-blur-sm"
          />
          <div className="absolute inset-y-0 right-0 flex w-[19rem] max-w-[85vw] flex-col gap-5 overflow-y-auto bg-[var(--surface-bg)] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <Logo />
              <button
                type="button"
                onClick={() => setDrawer(false)}
                aria-label="Close"
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {navList}
            {statsCard}
            <div className="flex items-center gap-2">
              <LocaleSwitch locale={locale} className="flex-1 p-1" />
              <ThemeToggle />
            </div>
            {userRow}
            <Link href={`${base}/tutor`} className={buttonClass('accent', 'md', 'mt-auto')}>
              <UstozOwl size={24} />
              {t('sidebar.promoTitle')}
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
