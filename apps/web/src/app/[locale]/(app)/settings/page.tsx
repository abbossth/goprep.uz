'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState, type FormEvent } from 'react';
import { Check, ChevronRight, Eye, EyeOff, KeyRound, ShieldCheck, UserRound } from 'lucide-react';
import { buttonClass, Card, cn } from '@goprep/ui';
import { LocaleSwitch, ThemeToggle } from '@/components/preferences';
import { ApiError, apiFetch } from '@/lib/api-client';

interface AiSettings {
  source: 'admin' | 'env' | 'none';
  last4: string | null;
  error: string | null;
  envConfigured: boolean;
  updatedAt: string | null;
  updatedBy: { name: string; email: string } | null;
}

export default function SettingsPage() {
  const t = useTranslations('settings');
  const locale = useLocale();
  const [role, setRole] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ user: { role: string } }>('/auth/me')
      .then(({ user }) => setRole(user.role))
      .catch(() => undefined);
  }, []);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{t('title')}</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('subtitle')}</p>
      </header>

      <Card className="divide-y divide-slate-100 p-0 dark:divide-white/[0.07]">
        <div className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <p className="font-bold">{t('language')}</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('languageHint')}</p>
          </div>
          <LocaleSwitch locale={locale} className="w-56" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <p className="font-bold">{t('theme')}</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('themeHint')}</p>
          </div>
          <ThemeToggle />
        </div>
        <Link
          href={`/${locale}/profile`}
          className="flex items-center justify-between gap-3 p-5 transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.03]"
        >
          <span className="flex items-center gap-3">
            <UserRound className="h-5 w-5 text-slate-400" />
            <span>
              <span className="block font-bold">{t('profile')}</span>
              <span className="block text-sm text-slate-500 dark:text-slate-400">
                {t('profileHint')}
              </span>
            </span>
          </span>
          <ChevronRight className="h-5 w-5 text-slate-400" />
        </Link>
      </Card>

      {role === 'ADMIN' ? <AiKeyCard /> : null}
    </div>
  );
}

function AiKeyCard() {
  const t = useTranslations('settings.ai');
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState<'save' | 'clear' | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    apiFetch<AiSettings>('/admin/settings/ai')
      .then(setSettings)
      .catch(() => setMessage({ tone: 'error', text: t('loadError') }));
  }, [t]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy('save');
    setMessage(null);
    try {
      const next = await apiFetch<AiSettings>('/admin/settings/ai', {
        method: 'PUT',
        body: JSON.stringify({ apiKey: apiKey.trim() }),
      });
      setSettings(next);
      setApiKey('');
      setReveal(false);
      setMessage({ tone: 'ok', text: t('saved') });
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined;
      setMessage({
        tone: 'error',
        text:
          code === 'INVALID_KEY'
            ? t('invalid')
            : code === 'KEY_CHECK_FAILED'
              ? t('unreachable')
              : t('saveError'),
      });
    } finally {
      setBusy(null);
    }
  }

  async function clear() {
    setBusy('clear');
    setMessage(null);
    try {
      setSettings(await apiFetch<AiSettings>('/admin/settings/ai', { method: 'DELETE' }));
      setMessage({ tone: 'ok', text: t('cleared') });
    } catch {
      setMessage({ tone: 'error', text: t('saveError') });
    } finally {
      setBusy(null);
      setConfirmClear(false);
    }
  }

  const sourceLabel =
    settings?.source === 'admin'
      ? t('sourceAdmin')
      : settings?.source === 'env'
        ? t('sourceEnv')
        : t('sourceNone');

  return (
    <Card className="space-y-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
          <KeyRound className="h-5 w-5" />
        </span>
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            {t('title')}
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-white/10 dark:text-slate-300">
              <ShieldCheck className="h-3 w-3" />
              {t('adminOnly')}
            </span>
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{t('hint')}</p>
        </div>
      </div>

      <dl className="grid gap-3 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-3 dark:bg-white/[0.04]">
        <div>
          <dt className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t('source')}
          </dt>
          <dd
            className={cn(
              'mt-0.5 font-bold',
              settings?.source === 'none' && 'text-rose-600 dark:text-rose-400',
            )}
          >
            {settings ? sourceLabel : '…'}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t('current')}
          </dt>
          <dd className="mt-0.5 font-mono font-bold">
            {settings?.last4 ? `••••••••${settings.last4}` : '—'}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t('updated')}
          </dt>
          <dd className="mt-0.5 font-bold">
            {settings?.updatedAt
              ? `${new Date(settings.updatedAt).toLocaleString()}${settings.updatedBy ? ` · ${settings.updatedBy.name}` : ''}`
              : '—'}
          </dd>
        </div>
      </dl>

      {settings?.error ? (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 dark:bg-amber-400/10 dark:text-amber-200">
          {t('decryptFailed')}
        </p>
      ) : null}

      <form onSubmit={save} className="space-y-3">
        <label
          htmlFor="gemini-key"
          className="block text-sm font-bold text-slate-700 dark:text-slate-200"
        >
          {t('newKey')}
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <input
              id="gemini-key"
              type={reveal ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value);
                setMessage(null);
              }}
              placeholder="AIza… / AQ.…"
              autoComplete="off"
              spellCheck={false}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 pr-11 font-mono text-sm outline-none transition focus:border-brand-400 focus:ring-4 focus:ring-brand-500/15 dark:border-white/10 dark:bg-white/5"
            />
            <button
              type="button"
              onClick={() => setReveal((v) => !v)}
              aria-label={reveal ? t('hide') : t('show')}
              className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center text-slate-400 hover:text-slate-700 dark:hover:text-white"
            >
              {reveal ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <button
            type="submit"
            disabled={busy !== null || apiKey.trim().length < 20}
            className={buttonClass('primary', 'md')}
          >
            {busy === 'save' ? t('checking') : t('save')}
          </button>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{t('saveHint')}</p>
      </form>

      {message ? (
        <p
          role="status"
          className={cn(
            'inline-flex items-center gap-1.5 text-sm font-semibold',
            message.tone === 'ok'
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-rose-600 dark:text-rose-400',
          )}
        >
          {message.tone === 'ok' ? <Check className="h-4 w-4" /> : null}
          {message.text}
        </p>
      ) : null}

      {settings?.source === 'admin' ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-white/[0.07]">
          {confirmClear ? (
            <>
              <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                {settings.envConfigured ? t('clearConfirm') : t('clearConfirmNoEnv')}
              </span>
              <button
                type="button"
                onClick={() => void clear()}
                disabled={busy !== null}
                className={buttonClass('danger', 'sm')}
              >
                {t('clearYes')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className={buttonClass('ghost', 'sm')}
              >
                {t('cancel')}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className={buttonClass('outline', 'sm')}
            >
              {t('clear')}
            </button>
          )}
        </div>
      ) : null}
    </Card>
  );
}
