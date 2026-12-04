'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Check, Globe, Monitor, Moon, Sun } from 'lucide-react';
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

const LOCALES = [
  { code: 'uz', name: 'O‘zbekcha' },
  { code: 'ru', name: 'Русский' },
  { code: 'en', name: 'English' },
] as const;

/** Compact language picker: a quiet "globe + code" button with a small menu. */
export function LocaleSwitch({
  locale,
  className,
  placement = 'down',
}: {
  locale: string;
  className?: string;
  placement?: 'up' | 'down';
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function switchTo(next: string) {
    setOpen(false);
    if (next === locale) return;
    const segments = pathname.split('/');
    segments[1] = next;
    router.push(segments.join('/') || `/${next}`);
  }

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Language"
        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold uppercase tracking-wide text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
      >
        <Globe className="h-[18px] w-[18px]" />
        {locale}
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-label="Language"
          className={cn(
            'absolute left-0 z-50 min-w-40 rounded-2xl border border-slate-200/80 bg-white p-1 shadow-lg shadow-slate-900/5 dark:border-white/10 dark:bg-ink-800',
            placement === 'up' ? 'bottom-full mb-2' : 'top-full mt-2',
          )}
        >
          {LOCALES.map(({ code, name }) => (
            <li key={code}>
              <button
                type="button"
                role="option"
                aria-selected={locale === code}
                onClick={() => switchTo(code)}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm transition-colors hover:bg-slate-50 dark:hover:bg-white/5',
                  locale === code
                    ? 'font-bold text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300',
                )}
              >
                {name}
                {locale === code ? (
                  <Check className="h-4 w-4 text-brand-600 dark:text-brand-300" />
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
