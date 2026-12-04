'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronsUpDown, LogOut, Settings, ShieldCheck, UserRound } from 'lucide-react';
import { cn } from '@goprep/ui';

interface MenuUser {
  name: string;
  email: string;
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
}

/**
 * The account card at the bottom of the sidebar. Clicking it opens a menu above it with the
 * profile, settings, admin panel (admins only) and sign out.
 */
export function UserMenu({
  user,
  base,
  onLogout,
}: {
  user: MenuUser | null;
  base: string;
  onLogout: () => void;
}) {
  const t = useTranslations('app');
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  // Close on navigation, outside click and Escape.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function onMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
    items[(next + items.length) % items.length]?.focus();
  }

  const itemCls =
    'flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-700 outline-none transition-colors hover:bg-slate-100 focus-visible:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10 dark:focus-visible:bg-white/10';

  return (
    <div ref={rootRef} className="relative">
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={t('userMenu.label')}
          onKeyDown={onMenuKey}
          className="animate-menu-up absolute inset-x-0 bottom-full z-40 mb-2 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-xl shadow-slate-900/10 dark:border-white/10 dark:bg-ink-800 dark:shadow-black/40"
        >
          <div className="px-3 pb-2 pt-1.5">
            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
              {user?.name}
            </p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user?.email}</p>
          </div>
          <div className="my-1 h-px bg-slate-100 dark:bg-white/10" />
          <Link href={`${base}/profile`} role="menuitem" className={itemCls}>
            <UserRound className="h-[18px] w-[18px]" />
            {t('userMenu.profile')}
          </Link>
          <Link href={`${base}/settings`} role="menuitem" className={itemCls}>
            <Settings className="h-[18px] w-[18px]" />
            {t('userMenu.settings')}
          </Link>
          {user?.role === 'ADMIN' ? (
            <Link href={`${base}/admin`} role="menuitem" className={itemCls}>
              <ShieldCheck className="h-[18px] w-[18px]" />
              {t('userMenu.admin')}
            </Link>
          ) : null}
          <div className="my-1 h-px bg-slate-100 dark:bg-white/10" />
          <button
            type="button"
            role="menuitem"
            onClick={onLogout}
            className={cn(
              itemCls,
              'text-rose-600 hover:bg-rose-50 focus-visible:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10 dark:focus-visible:bg-rose-500/10',
            )}
          >
            <LogOut className="h-[18px] w-[18px]" />
            {t('nav.logout')}
          </button>
        </div>
      ) : null}

      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className={cn(
          'flex w-full cursor-pointer items-center gap-3 rounded-2xl px-2 py-2 text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/[0.06]',
          open && 'bg-slate-100 dark:bg-white/[0.06]',
        )}
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 text-sm font-extrabold text-white">
          {(user?.name ?? '?').trim().charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-sm font-bold text-slate-900 dark:text-white">
            {user?.name ?? '…'}
          </span>
          <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
            {user?.email ?? ''}
          </span>
        </span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>
    </div>
  );
}
