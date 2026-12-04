'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Badge, BandPill, Card } from '@goprep/ui';
import { AI_SCORE_DISCLAIMER } from '@goprep/shared';
import { apiFetch } from '@/lib/api-client';

interface DashboardData {
  user: { name: string; email: string; profile?: { targetBand: number; testType: string } } | null;
  quota: {
    planName: string;
    checks: {
      WRITING_CHECK: { used: number; limit: number; remaining: number };
      SPEAKING_MOCK: { used: number; limit: number; remaining: number };
      TUTOR_MESSAGE: { used: number; limit: number; remaining: number };
    };
  };
  dashboard: {
    estimatedBands: {
      listening: number | null;
      reading: number | null;
      writing: number | null;
      speaking: number | null;
      overall: number | null;
    };
    trends: {
      listening: number | null;
      reading: number | null;
      writing: number | null;
      speaking: number | null;
    };
    progressChart: Array<{ date: string; skill: string; band: number }>;
    streakDays: number;
    weakAreas: string[];
    recentSubmissions: Array<{
      id: string;
      type: string;
      status: string;
      createdAt: string;
      evaluation?: { overallBand: number } | null;
    }>;
    recentAttempts: Array<{
      id: string;
      bandScore: number | null;
      rawScore: number | null;
      startedAt: string;
      test: { slug: string; title: string; skill: string };
    }>;
  };
}

export default function DashboardPage() {
  const { locale } = useParams<{ locale: string }>();
  const t = useTranslations('dashboard');
  const tCommon = useTranslations('common');
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<DashboardData>('/users/me')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : tCommon('signInRequired')));
  }, [tCommon]);

  if (error) {
    return (
      <Card className="mx-auto max-w-md space-y-3 text-center">
        <p className="text-sm text-slate-600 dark:text-slate-300">{error}</p>
        <Link
          href={`/${locale}/auth`}
          className="inline-flex rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white"
        >
          {tCommon('goToAuth')}
        </Link>
      </Card>
    );
  }

  if (!data) {
    return <p className="text-sm text-slate-500">{tCommon('loading')}</p>;
  }

  const bands = data.dashboard.estimatedBands;
  const trends = data.dashboard.trends;
  const chartPoints = data.dashboard.progressChart;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">
            {t('greeting', { name: data.user?.name ?? '' })}
          </h1>
          <p className="text-sm text-slate-500">
            {t('meta', {
              target: (data.user?.profile?.targetBand ?? 7.0).toFixed(1),
              plan: data.quota.planName,
              streak: data.dashboard.streakDays,
            })}
          </p>
        </div>
        {bands.overall !== null && <BandPill band={bands.overall} label="Overall" />}
      </div>

      {/* 4 Skill Cards + Trend */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(['listening', 'reading', 'writing', 'speaking'] as const).map((skill) => {
          const trend = trends[skill];
          return (
            <Card key={skill} className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {skill}
                </span>
                {trend !== null && trend !== 0 && (
                  <Badge tone={trend > 0 ? 'emerald' : 'rose'}>
                    {trend > 0 ? `+${trend}` : trend}
                  </Badge>
                )}
              </div>
              <p className="text-3xl font-extrabold text-brand-600 dark:text-brand-400">
                {bands[skill] !== null ? bands[skill]!.toFixed(1) : '—'}
              </p>
            </Card>
          );
        })}
      </div>

      {/* Progress Chart */}
      {chartPoints.length > 0 && (
        <Card className="space-y-3">
          <h2 className="text-base font-bold">{t('progressChart')}</h2>
          <svg
            viewBox="0 0 600 160"
            className="h-40 w-full"
            role="img"
            aria-label={t('progressChart')}
          >
            <line x1="30" y1="130" x2="580" y2="130" stroke="#94a3b8" strokeWidth="1" />
            <line x1="30" y1="20" x2="30" y2="130" stroke="#94a3b8" strokeWidth="1" />
            <polyline
              fill="none"
              stroke="#0d9488"
              strokeWidth="3"
              points={chartPoints
                .map((pt, idx) => {
                  const x =
                    chartPoints.length === 1
                      ? 300
                      : 40 + (idx / (chartPoints.length - 1)) * 530;
                  const y = 130 - ((pt.band - 3) / 6) * 105;
                  return `${x},${Math.max(20, Math.min(130, y))}`;
                })
                .join(' ')}
            />
            {chartPoints.map((pt, idx) => {
              const x =
                chartPoints.length === 1
                  ? 300
                  : 40 + (idx / (chartPoints.length - 1)) * 530;
              const y = Math.max(20, Math.min(130, 130 - ((pt.band - 3) / 6) * 105));
              return (
                <g key={idx}>
                  <circle cx={x} cy={y} r="4" fill="#0d9488" />
                  <text x={x - 10} y={y - 8} fontSize="10" fill="currentColor">
                    {pt.band.toFixed(1)}
                  </text>
                </g>
              );
            })}
          </svg>
        </Card>
      )}

      {/* Quota + Weak Areas */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-base font-bold">{t('weeklyQuota', { plan: data.quota.planName })}</h2>
          <div className="space-y-2 text-sm">
            <p>
              {t('writingChecks')}: {data.quota.checks.WRITING_CHECK.used} /{' '}
              {data.quota.checks.WRITING_CHECK.limit}
            </p>
            <p>
              {t('speakingMocks')}: {data.quota.checks.SPEAKING_MOCK.used} /{' '}
              {data.quota.checks.SPEAKING_MOCK.limit}
            </p>
            <p>
              {t('tutorMessages')}: {data.quota.checks.TUTOR_MESSAGE.used} /{' '}
              {data.quota.checks.TUTOR_MESSAGE.limit}
            </p>
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-base font-bold">{t('weakAreas')}</h2>
          <div className="flex flex-wrap gap-2">
            {data.dashboard.weakAreas.length > 0 ? (
              data.dashboard.weakAreas.map((area) => (
                <Badge key={area} tone="amber">
                  {area}
                </Badge>
              ))
            ) : (
              <p className="text-sm text-slate-500">{t('weakEmpty')}</p>
            )}
          </div>
          <p className="text-xs text-slate-500">{AI_SCORE_DISCLAIMER}</p>
        </Card>
      </div>

      {/* History */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-base font-bold">{t('recentSubmissions')}</h2>
          {data.dashboard.recentSubmissions.length === 0 ? (
            <p className="text-sm text-slate-500">{t('noSubmissions')}</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {data.dashboard.recentSubmissions.map((sub) => (
                <Link
                  key={sub.id}
                  href={
                    sub.type.startsWith('WRITING')
                      ? `/${locale}/writing?submissionId=${sub.id}`
                      : `/${locale}/speaking`
                  }
                  className="flex items-center justify-between py-2.5 text-sm hover:opacity-80"
                >
                  <div>
                    <span className="font-semibold">{sub.type}</span>{' '}
                    <Badge
                      tone={
                        sub.status === 'DONE'
                          ? 'emerald'
                          : sub.status === 'FAILED'
                            ? 'rose'
                            : 'neutral'
                      }
                    >
                      {sub.status}
                    </Badge>
                  </div>
                  <span className="font-bold tabular-nums">
                    {sub.evaluation ? `Band ${sub.evaluation.overallBand.toFixed(1)}` : '—'}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-3">
          <h2 className="text-base font-bold">{t('recentAttempts')}</h2>
          {data.dashboard.recentAttempts.length === 0 ? (
            <p className="text-sm text-slate-500">{t('noAttempts')}</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {data.dashboard.recentAttempts.map((att) => (
                <Link
                  key={att.id}
                  href={`/${locale}/practice?slug=${att.test.slug}`}
                  className="flex items-center justify-between py-2.5 text-sm hover:opacity-80"
                >
                  <span className="truncate pr-2 font-medium">{att.test.title}</span>
                  <span className="shrink-0 font-bold tabular-nums">
                    {att.bandScore !== null ? `Band ${att.bandScore.toFixed(1)}` : '—'}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
