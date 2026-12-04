'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AudioLines, Info, Infinity as InfinityIcon, MessageSquareText } from 'lucide-react';
import { cn } from '@goprep/ui';
import { apiFetch } from '@/lib/api-client';

export interface TutorLimits {
  unlimited: boolean;
  planName: string;
  voice: {
    used: number;
    limit: number;
    remaining: number;
    sessionMinutes: number;
    resetsAt: string;
  };
  messages: {
    used: number;
    limit: number;
    remaining: number | null;
    resetsAt: string;
  };
}

/** Loads what is left today/this week; `refresh` after a call or a message. */
export function useTutorLimits() {
  const [limits, setLimits] = useState<TutorLimits | null>(null);
  const refresh = useCallback(() => {
    apiFetch<TutorLimits>('/tutor/voice/limits')
      .then(setLimits)
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);
  return { limits, refresh };
}

/** "3 soat 20 daqiqa" until a reset time, ticking once a minute. */
function useCountdown(iso: string | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  if (!iso) return null;
  const minutes = Math.max(1, Math.round((new Date(iso).getTime() - now) / 60_000));
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
}

function Meter({ value, max, tone }: { value: number; max: number; tone: 'accent' | 'brand' }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div
      className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-500',
          pct === 0 ? 'bg-rose-500' : tone === 'accent' ? 'bg-accent-400' : 'bg-brand-500',
        )}
        style={{ width: `${Math.max(pct, value > 0 ? 4 : 0)}%` }}
      />
    </div>
  );
}

export function TutorLimitsCard({ limits }: { limits: TutorLimits | null }) {
  const t = useTranslations('tutor.limits');
  const voiceReset = useCountdown(limits?.voice.resetsAt);

  const duration = voiceReset
    ? voiceReset.hours === 0
      ? t('minutesOnly', { minutes: voiceReset.minutes })
      : voiceReset.minutes === 0
        ? t('hoursOnly', { hours: voiceReset.hours })
        : t('hoursMinutes', { hours: voiceReset.hours, minutes: voiceReset.minutes })
    : '…';
  const messagesUnlimited = limits ? limits.messages.limit < 0 : false;

  return (
    <section
      aria-labelledby="tutor-limits-title"
      className="rounded-3xl bg-white p-5 ring-1 ring-slate-200/70 sm:p-6 dark:bg-ink-800 dark:ring-white/[0.07]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="tutor-limits-title" className="text-base font-bold">
          {t('title')}
        </h2>
        {limits ? (
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600 dark:bg-white/10 dark:text-slate-300">
            {limits.unlimited ? t('unlimited') : t('plan', { plan: limits.planName })}
          </span>
        ) : null}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {/* Voice: per day */}
        <div className="rounded-2xl bg-slate-50 p-4 dark:bg-white/[0.04]">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
            <AudioLines className="h-4 w-4 text-accent-500" />
            {t('voiceTitle')}
          </p>
          {limits?.unlimited ? (
            <p className="mt-2 flex items-center gap-1.5 text-2xl font-extrabold">
              <InfinityIcon className="h-6 w-6" />
              <span className="text-sm font-semibold text-slate-500">{t('noLimit')}</span>
            </p>
          ) : (
            <>
              <p className="mt-2 text-2xl font-extrabold tabular-nums">
                {limits ? limits.voice.remaining : '–'}
                <span className="text-base font-bold text-slate-400">
                  {' '}
                  / {limits ? limits.voice.limit : '–'}
                </span>
                <span className="ml-2 text-sm font-semibold text-slate-500">{t('left')}</span>
              </p>
              <Meter
                value={limits?.voice.remaining ?? 0}
                max={limits?.voice.limit ?? 1}
                tone="accent"
              />
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {limits && limits.voice.remaining === 0
                  ? t('voiceEmpty', { time: duration })
                  : t('voiceReset', { time: duration })}
              </p>
            </>
          )}
        </div>

        {/* Messages: per week (a voice call also counts as one) */}
        <div className="rounded-2xl bg-slate-50 p-4 dark:bg-white/[0.04]">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
            <MessageSquareText className="h-4 w-4 text-brand-500" />
            {t('messagesTitle')}
          </p>
          {limits?.unlimited || messagesUnlimited ? (
            <p className="mt-2 flex items-center gap-1.5 text-2xl font-extrabold">
              <InfinityIcon className="h-6 w-6" />
              <span className="text-sm font-semibold text-slate-500">{t('noLimit')}</span>
            </p>
          ) : (
            <>
              <p className="mt-2 text-2xl font-extrabold tabular-nums">
                {limits?.messages.remaining ?? '–'}
                <span className="text-base font-bold text-slate-400">
                  {' '}
                  / {limits ? limits.messages.limit : '–'}
                </span>
                <span className="ml-2 text-sm font-semibold text-slate-500">{t('left')}</span>
              </p>
              <Meter
                value={limits?.messages.remaining ?? 0}
                max={limits?.messages.limit ?? 1}
                tone="brand"
              />
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {t('messagesReset')}
              </p>
            </>
          )}
        </div>
      </div>

      <p className="mt-4 flex gap-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {t('info', { minutes: limits?.voice.sessionMinutes ?? 5 })}
      </p>
    </section>
  );
}
