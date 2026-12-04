'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { cn } from '@goprep/ui';

type ThemePreference = 'light dark' | 'light' | 'dark';

/** Cycles system → dark → light; stored in localStorage and applied via the color-scheme meta tag. */
export function ThemeToggle({ className }: { className?: string }) {
  const t = useTranslations('nav');
  const [theme, setTheme] = useState<ThemePreference>('light dark');

  useEffect(() => {
    const stored = window.localStorage.getItem('color-scheme');
    if (stored === 'light' || stored === 'dark') setTheme(stored);
  }, []);

  function cycle() {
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

  const Icon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;
  return (
    <button
      type="button"
      onClick={cycle}
      aria-label={t('toggleTheme')}
      title={t('toggleTheme')}
      className={cn(
        'inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10',
        className,
      )}
    >
      <Icon className="h-[18px] w-[18px]" />
    </button>
  );
}

export function LocaleSwitch({ locale, className }: { locale: string; className?: string }) {
  const pathname = usePathname();
  const router = useRouter();

  function switchTo(next: string) {
    const segments = pathname.split('/');
    segments[1] = next;
    router.push(segments.join('/') || `/${next}`);
  }

  return (
    <div className={cn('flex rounded-xl bg-slate-100 p-0.5 text-xs dark:bg-white/10', className)}>
      {(['uz', 'ru', 'en'] as const).map((loc) => (
        <button
          key={loc}
          type="button"
          onClick={() => switchTo(loc)}
          aria-pressed={locale === loc}
          className={cn(
            'flex-1 cursor-pointer rounded-[10px] px-2 py-1 font-bold uppercase transition-colors',
            locale === loc
              ? 'bg-white text-slate-900 shadow-sm dark:bg-ink-700 dark:text-white'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
          )}
        >
          {loc}
        </button>
      ))}
    </div>
  );
}
