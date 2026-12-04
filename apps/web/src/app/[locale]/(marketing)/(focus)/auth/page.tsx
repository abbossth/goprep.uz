'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button, Card } from '@goprep/ui';
import { API_BASE_URL, apiFetch } from '@/lib/api-client';

interface AuthResponse {
  user: {
    id: string;
    email: string;
    name: string;
    profile?: { onboardingDone?: boolean } | null;
  };
}

interface ProvidersResponse {
  googleEnabled: boolean;
  telegramEnabled: boolean;
  telegramBotUsername: string | null;
}

declare global {
  interface Window {
    onTelegramAuth?: (tgUser: Record<string, unknown>) => void;
  }
}

export default function AuthPage() {
  const { locale } = useParams<{ locale: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations('auth');
  const tCommon = useTranslations('common');

  const resetToken = searchParams.get('resetToken');
  const verifyToken = searchParams.get('verifyToken');
  const nextPath = searchParams.get('next');

  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>(
    resetToken ? 'reset' : 'register',
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [providers, setProviders] = useState<ProvidersResponse>({
    googleEnabled: false,
    telegramEnabled: false,
    telegramBotUsername: null,
  });

  const telegramContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    apiFetch<ProvidersResponse>('/auth/providers')
      .then(setProviders)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!verifyToken) return;
    apiFetch('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token: verifyToken }),
    })
      .then(() => setNotice(t('verifySuccess')))
      .catch((err) => setError(err instanceof Error ? err.message : 'Verification failed'));
  }, [verifyToken, t]);

  useEffect(() => {
    if (!providers.telegramEnabled || !providers.telegramBotUsername) return;
    const container = telegramContainerRef.current;
    if (!container) return;

    window.onTelegramAuth = async (tgUser: Record<string, unknown>) => {
      setError(null);
      try {
        const res = await apiFetch<AuthResponse>('/auth/telegram', {
          method: 'POST',
          body: JSON.stringify(tgUser),
        });
        if (nextPath && nextPath.startsWith(`/${locale}`)) {
          router.push(nextPath);
        } else if (res.user.profile?.onboardingDone) {
          router.push(`/${locale}/dashboard`);
        } else {
          router.push(`/${locale}/onboarding`);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Telegram login failed');
      }
    };

    container.innerHTML = '';
    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-widget.js?22';
    script.async = true;
    script.setAttribute('data-telegram-login', providers.telegramBotUsername);
    script.setAttribute('data-size', 'large');
    script.setAttribute('data-onauth', 'onTelegramAuth(user)');
    script.setAttribute('data-request-access', 'write');
    container.appendChild(script);
  }, [providers, locale, router, nextPath]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (mode === 'forgot') {
        await apiFetch('/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setNotice(t('resetSent'));
        return;
      }

      if (mode === 'reset') {
        await apiFetch('/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token: resetToken, newPassword: password }),
        });
        setNotice(t('resetSuccess'));
        setMode('login');
        setPassword('');
        return;
      }

      const endpoint = mode === 'register' ? '/auth/register' : '/auth/login';
      const body =
        mode === 'register' ? { name, email, password, locale } : { email, password };
      const res = await apiFetch<AuthResponse>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (nextPath && nextPath.startsWith(`/${locale}`)) {
        router.push(nextPath);
      } else if (res.user.profile?.onboardingDone) {
        router.push(`/${locale}/dashboard`);
      } else {
        router.push(`/${locale}/onboarding`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md py-6">
      <Card className="space-y-6">
        {(mode === 'login' || mode === 'register') && (
          <div className="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {t('registerTab')}
            </button>
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {t('loginTab')}
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div className="space-y-1">
              <label htmlFor="name" className="text-sm font-medium">
                {t('nameLabel')}
              </label>
              <input
                id="name"
                type="text"
                required
                minLength={2}
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Azizbek Karimov"
                className="w-full rounded-xl border border-slate-300 bg-transparent px-3.5 py-2.5 text-sm outline-none focus:border-brand-500 dark:border-slate-700"
              />
            </div>
          )}

          {mode !== 'reset' && (
            <div className="space-y-1">
              <label htmlFor="email" className="text-sm font-medium">
                {t('emailLabel')}
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@goprep.uz"
                className="w-full rounded-xl border border-slate-300 bg-transparent px-3.5 py-2.5 text-sm outline-none focus:border-brand-500 dark:border-slate-700"
              />
            </div>
          )}

          {mode !== 'forgot' && (
            <div className="space-y-1">
              <label htmlFor="password" className="text-sm font-medium">
                {mode === 'reset' ? t('newPassword') : t('passwordLabel')}
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={8}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('passwordHint')}
                className="w-full rounded-xl border border-slate-300 bg-transparent px-3.5 py-2.5 text-sm outline-none focus:border-brand-500 dark:border-slate-700"
              />
            </div>
          )}

          {notice && (
            <p className="rounded-lg bg-emerald-50 p-2.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              {notice}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-lg bg-rose-50 p-2.5 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
            >
              {error}
            </p>
          )}

          <Button type="submit" className="w-full" disabled={loading}>
            {loading
              ? tCommon('loading')
              : mode === 'register'
                ? t('createAccount')
                : mode === 'login'
                  ? t('signIn')
                  : mode === 'forgot'
                    ? t('sendReset')
                    : t('savePassword')}
          </Button>
        </form>

        <div className="text-center text-xs">
          {mode === 'login' && (
            <button
              type="button"
              onClick={() => setMode('forgot')}
              className="font-medium text-brand-600 underline cursor-pointer dark:text-brand-400"
            >
              {t('forgotLink')}
            </button>
          )}
          {(mode === 'forgot' || mode === 'reset') && (
            <button
              type="button"
              onClick={() => setMode('login')}
              className="font-medium text-brand-600 underline cursor-pointer dark:text-brand-400"
            >
              {t('backToLogin')}
            </button>
          )}
        </div>

        {(providers.googleEnabled || providers.telegramEnabled) && (
          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <p className="text-center text-xs uppercase text-slate-400">{t('orContinue')}</p>
            {providers.googleEnabled && (
              <a
                href={`${API_BASE_URL}/auth/google?locale=${locale}`}
                className="flex h-11 w-full items-center justify-center rounded-xl border border-slate-300 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                {t('googleBtn')}
              </a>
            )}
            {providers.telegramEnabled && (
              <div ref={telegramContainerRef} className="flex justify-center" />
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
