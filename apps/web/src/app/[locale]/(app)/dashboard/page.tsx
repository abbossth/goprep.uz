'use client';

import { useEffect, useState, type ComponentType } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  ArrowRight,
  BookOpenCheck,
  CalendarDays,
  Check,
  Flag,
  Flame,
  Headphones,
  Mic,
  PenLine,
  Sparkles,
  Star,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Badge, Card, buttonClass, cn } from '@goprep/ui';
import { UstozOwl } from '@/components/brand/UstozOwl';
import { apiFetch } from '@/lib/api-client';

type SkillKey = 'listening' | 'reading' | 'writing' | 'speaking';
type PlanKind = 'TUTOR' | 'SPEAKING' | 'WRITING' | 'READING' | 'LISTENING';

interface QuotaCheck {
  used: number;
  limit: number;
  remaining: number;
}

interface DashboardData {
  user: { name: string; email: string } | null;
  quota: {
    planName: string;
    checks: { WRITING_CHECK: QuotaCheck; SPEAKING_MOCK: QuotaCheck; TUTOR_MESSAGE: QuotaCheck };
  };
  dashboard: {
    estimatedBands: Record<SkillKey | 'overall', number | null>;
    trends: Record<SkillKey, number | null>;
    progressChart: Array<{ date: string; skill: string; band: number }>;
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
      startedAt: string;
      test: { slug: string; title: string; skill: string };
    }>;
    progress: {
      today: string;
      level: {
        level: number;
        xp: number;
        currentLevelXp: number;
        nextLevelXp: number;
        progress: number;
      };
      streak: { current: number; longest: number; activeToday: boolean };
      exam: { date: string | null; daysLeft: number | null };
      bands: { current: number | null; forecast: number | null; target: number };
      plan: Array<{ id: string; kind: PlanKind; minutes: number; xp: number; done: boolean }>;
      activity: Array<{ date: string; count: number }>;
      activeDaysLast14: number;
    };
  };
}

const SKILLS: Array<{
  key: SkillKey;
  icon: ComponentType<{ className?: string }>;
  color: string;
  path: string;
}> = [
  { key: 'listening', icon: Headphones, color: 'sky', path: 'practice' },
  { key: 'reading', icon: BookOpenCheck, color: 'violet', path: 'practice' },
  { key: 'writing', icon: PenLine, color: 'accent', path: 'writing' },
  { key: 'speaking', icon: Mic, color: 'emerald', path: 'speaking' },
];

const SKILL_STYLES: Record<string, { tile: string; stroke: string }> = {
  sky: { tile: 'bg-sky-500 text-white', stroke: 'stroke-sky-500' },
  violet: { tile: 'bg-violet-500 text-white', stroke: 'stroke-violet-500' },
  accent: { tile: 'bg-accent-400 text-ink-900', stroke: 'stroke-accent-500' },
  emerald: { tile: 'bg-emerald-500 text-white', stroke: 'stroke-emerald-500' },
};

const PLAN_META: Record<
  PlanKind,
  { icon: ComponentType<{ className?: string }>; path: string; tile: string }
> = {
  TUTOR: { icon: Sparkles, path: 'tutor', tile: 'bg-brand-600 text-white' },
  SPEAKING: { icon: Mic, path: 'speaking', tile: 'bg-emerald-500 text-white' },
  WRITING: { icon: PenLine, path: 'writing', tile: 'bg-accent-400 text-ink-900' },
  READING: { icon: BookOpenCheck, path: 'practice', tile: 'bg-violet-500 text-white' },
  LISTENING: { icon: Headphones, path: 'practice', tile: 'bg-sky-500 text-white' },
};

/** Sunday-first, matching Date#getUTCDay. */
const UZ_WEEKDAYS = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];

const CRITERIA_LABELS: Record<string, string> = {
  fluencyCoherence: 'Fluency & Coherence',
  lexicalResource: 'Lexical Resource',
  grammaticalRange: 'Grammar Range & Accuracy',
  pronunciation: 'Pronunciation',
  taskAchievement: 'Task Achievement',
  taskResponse: 'Task Response',
  coherenceCohesion: 'Coherence & Cohesion',
};

function humanize(key: string) {
  return (
    CRITERIA_LABELS[key] ??
    key
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

export default function DashboardPage() {
  const { locale } = useParams<{ locale: string }>();
  const t = useTranslations('app.dashboard');
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    apiFetch<DashboardData>('/users/me')
      .then(setData)
      .catch(() => setError(true));
  }, []);

  if (error) {
    return (
      <Card className="mx-auto max-w-md space-y-4 text-center">
        <UstozOwl size={88} mood="thinking" className="mx-auto" />
        <p className="text-slate-600 dark:text-slate-300">{t('error')}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className={buttonClass('primary', 'md')}
        >
          ↻
        </button>
      </Card>
    );
  }

  if (!data) return <DashboardSkeleton />;

  const p = data.dashboard.progress;
  const base = `/${locale}`;
  const firstName = (data.user?.name ?? '').trim().split(/\s+/)[0] ?? '';
  const hour = new Date().getHours();
  const greetingKey = hour < 11 ? 'greetingMorning' : hour < 18 ? 'greetingDay' : 'greetingEvening';
  const doneCount = p.plan.filter((task) => task.done).length;
  const hasAnyScore = p.bands.current !== null;

  const tip = !hasAnyScore
    ? t('tips.start')
    : p.exam.daysLeft === null
      ? t('tips.noExam')
      : doneCount === p.plan.length
        ? t('tips.done')
        : p.streak.current > 1
          ? t('tips.streak', { count: p.streak.current })
          : t('tips.default', { count: p.plan.length - doneCount });

  return (
    <div className="space-y-6">
      {/* Greeting + Ustoz tip */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1">
          <h1 className="text-3xl font-extrabold text-slate-950 dark:text-white">
            {t(greetingKey, { name: firstName })}
          </h1>
          <p className="text-slate-500 dark:text-slate-400">{t('subtitle')}</p>
        </div>
        <div className="flex items-end gap-2 md:max-w-sm">
          <div className="relative flex-1 rounded-2xl rounded-br-md border border-brand-100 bg-brand-50 px-4 py-3 text-sm font-medium leading-snug text-brand-900 dark:border-brand-400/20 dark:bg-brand-500/10 dark:text-brand-100">
            {tip}
          </div>
          <UstozOwl
            size={64}
            mood={doneCount === p.plan.length ? 'happy' : 'talking'}
            className="shrink-0"
          />
        </div>
      </div>

      {/* Exam + forecast hero, streak, level */}
      <div className="grid gap-4 lg:grid-cols-3">
        <ExamHero t={t} p={p} base={base} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <StreakCard t={t} p={p} locale={locale} />
          <LevelCard t={t} p={p} />
        </div>
      </div>

      {/* Today's plan + quota */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="space-y-4 rounded-4xl p-6 lg:col-span-2">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              {t('plan.title')}
            </h2>
            <Badge tone={doneCount === p.plan.length ? 'emerald' : 'brand'}>
              {doneCount === p.plan.length
                ? t('plan.allDone')
                : t('plan.progress', { done: doneCount, total: p.plan.length })}
            </Badge>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
            <div
              className="h-full rounded-full bg-emerald-500 transition-[width] duration-700"
              style={{ width: `${(doneCount / Math.max(1, p.plan.length)) * 100}%` }}
            />
          </div>
          <ul className="space-y-2.5">
            {p.plan.map((task) => {
              const meta = PLAN_META[task.kind];
              const Icon = meta.icon;
              return (
                <li key={task.id}>
                  <Link
                    href={`${base}/${meta.path}`}
                    className={cn(
                      'group flex items-center gap-4 rounded-3xl border p-3.5 transition-colors',
                      task.done
                        ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/20 dark:bg-emerald-500/[0.06]'
                        : 'border-slate-200 hover:border-brand-300 hover:bg-brand-50/40 dark:border-white/10 dark:hover:border-brand-400/40 dark:hover:bg-brand-500/[0.06]',
                    )}
                  >
                    <span
                      className={cn(
                        'grid h-11 w-11 shrink-0 place-items-center rounded-2xl',
                        task.done ? 'bg-emerald-500 text-white' : meta.tile,
                      )}
                    >
                      {task.done ? (
                        <Check className="h-5 w-5" strokeWidth={3} />
                      ) : (
                        <Icon className="h-5 w-5" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          'font-bold',
                          task.done
                            ? 'text-slate-500 line-through dark:text-slate-400'
                            : 'text-slate-900 dark:text-white',
                        )}
                      >
                        {t(`plan.tasks.${task.kind}.title`)}
                      </p>
                      <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                        {t(`plan.tasks.${task.kind}.desc`)}
                      </p>
                    </div>
                    <div className="hidden shrink-0 text-right text-xs font-bold sm:block">
                      <p className="text-slate-500 dark:text-slate-400">
                        {t('plan.minutes', { count: task.minutes })}
                      </p>
                      <p className="text-accent-600 dark:text-accent-300">+{task.xp} XP</p>
                    </div>
                    <span
                      className={cn(
                        'hidden shrink-0 sm:inline-flex',
                        task.done
                          ? 'text-sm font-bold text-emerald-600 dark:text-emerald-300'
                          : buttonClass('primary', 'sm'),
                      )}
                    >
                      {task.done ? t('plan.done') : t('plan.start')}
                    </span>
                    <ArrowRight className="h-5 w-5 shrink-0 text-slate-400 sm:hidden" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
        <QuotaCard t={t} quota={data.quota} />
      </div>

      {/* Skills */}
      <section className="space-y-3">
        <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
          {t('skills.title')}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {SKILLS.map((skill) => {
            const band = data.dashboard.estimatedBands[skill.key];
            const trend = data.dashboard.trends[skill.key];
            const points = data.dashboard.progressChart
              .filter((pt) => pt.skill === skill.key.toUpperCase())
              .map((pt) => pt.band);
            const style = SKILL_STYLES[skill.color]!;
            const Icon = skill.icon;
            return (
              <Card key={skill.key} className="flex flex-col gap-3 rounded-4xl p-5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2.5 font-bold text-slate-900 dark:text-white">
                    <span className={cn('grid h-9 w-9 place-items-center rounded-xl', style.tile)}>
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    {t(`skills.${skill.key}`)}
                  </span>
                  {trend !== null && trend !== 0 ? (
                    <Badge tone={trend > 0 ? 'emerald' : 'rose'}>
                      {trend > 0 ? (
                        <TrendingUp className="h-3 w-3" />
                      ) : (
                        <TrendingDown className="h-3 w-3" />
                      )}
                      {trend > 0 ? `+${trend}` : trend}
                    </Badge>
                  ) : null}
                </div>
                <div className="flex items-end justify-between gap-2">
                  <p className="font-display text-4xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {band !== null ? (
                      band.toFixed(1)
                    ) : (
                      <span className="text-lg text-slate-400">{t('skills.noScore')}</span>
                    )}
                  </p>
                  <Sparkline values={points} className={style.stroke} />
                </div>
                <Link
                  href={`${base}/${skill.path}`}
                  className={buttonClass('outline', 'sm', 'mt-auto w-full')}
                >
                  {t('skills.practice')}
                </Link>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Activity + weak areas */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="space-y-4 rounded-4xl p-6 lg:col-span-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                {t('activity.title')}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">{t('activity.subtitle')}</p>
            </div>
            <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              {t('activity.activeDays', { count: p.activeDaysLast14 })}
            </span>
          </div>
          <Heatmap
            days={p.activity}
            lessLabel={t('activity.less')}
            moreLabel={t('activity.more')}
          />
        </Card>
        <Card className="space-y-4 rounded-4xl p-6">
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
            {t('weak.title')}
          </h2>
          {data.dashboard.weakAreas.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {data.dashboard.weakAreas.map((area) => (
                <Badge key={area} tone="amber" className="px-3 py-1 text-[13px]">
                  {humanize(area)}
                </Badge>
              ))}
            </div>
          ) : (
            <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              {t('weak.empty')}
            </p>
          )}
        </Card>
      </div>

      <RecentResults t={t} data={data} base={base} locale={locale} />
    </div>
  );
}

type T = ReturnType<typeof useTranslations<'app.dashboard'>>;
type Progress = DashboardData['dashboard']['progress'];

/* ------------------------------------------------------------------ */

function ExamHero({ t, p, base }: { t: T; p: Progress; base: string }) {
  const onboardingHref = `${base}/onboarding`;
  const { current, forecast, target } = p.bands;
  const daysLeft = p.exam.daysLeft;
  const min = Math.min(4, current ?? 4, target - 1);
  const max = 9;
  const pct = (v: number) => `${((v - min) / (max - min)) * 100}%`;
  const gap = current !== null ? Math.max(0, target - (forecast ?? current)) : null;
  const ticks = Array.from({ length: (max - min) * 2 + 1 }, (_, i) => min + i * 0.5);

  return (
    <div className="relative flex flex-col overflow-hidden rounded-4xl bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 p-6 text-white shadow-xl shadow-brand-900/20 sm:p-7 lg:col-span-2">
      <div className="bg-girih pointer-events-none absolute inset-0 opacity-30 mix-blend-overlay" />
      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold text-brand-100">
            <CalendarDays className="h-4 w-4" />
            {t('exam.title')}
          </p>
          <p className="font-display mt-1 text-4xl font-extrabold">
            {daysLeft === null
              ? t('exam.noDate')
              : daysLeft === 0
                ? t('exam.today')
                : daysLeft < 0
                  ? t('exam.passed')
                  : t('exam.days', { count: daysLeft })}
          </p>
        </div>
        <Link href={onboardingHref} className={buttonClass('accent', 'sm')}>
          {daysLeft === null || daysLeft < 0 ? t('exam.setDate') : t('exam.change')}
        </Link>
      </div>

      <div className="relative mt-auto pt-8">
        {current === null ? (
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <UstozOwl size={96} mood="happy" className="shrink-0 animate-float text-black" />
            <div className="space-y-4">
              <p className="text-lg font-semibold leading-snug text-brand-50">
                {t('scale.noData')}
              </p>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`${base}/writing`}
                  className={buttonClass('secondary', 'sm', 'dark:bg-white dark:text-ink-900')}
                >
                  <PenLine className="h-4 w-4" />
                  Writing
                </Link>
                <Link
                  href={`${base}/speaking`}
                  className={buttonClass('secondary', 'sm', 'dark:bg-white dark:text-ink-900')}
                >
                  <Mic className="h-4 w-4" />
                  Speaking
                </Link>
                <Link
                  href={`${base}/practice`}
                  className={buttonClass('secondary', 'sm', 'dark:bg-white dark:text-ink-900')}
                >
                  <BookOpenCheck className="h-4 w-4" />
                  Reading
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-5 grid grid-cols-3 gap-2">
              <ScaleStat label={t('scale.now')} value={current} dot="bg-white" />
              <ScaleStat label={t('scale.forecast')} value={forecast} dot="bg-accent-300" />
              <ScaleStat label={t('scale.target')} value={target} flag />
            </div>
            <div className="relative h-3 rounded-full bg-white/15">
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-white"
                style={{ width: pct(current) }}
              />
              {forecast !== null && forecast > current ? (
                <div
                  className="absolute inset-y-0 rounded-full bg-[repeating-linear-gradient(90deg,var(--color-accent-300)_0_8px,transparent_8px_13px)]"
                  style={{ left: pct(current), width: `calc(${pct(forecast)} - ${pct(current)})` }}
                />
              ) : null}
              {forecast !== null && forecast !== current ? (
                <span
                  className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-brand-700 bg-accent-300"
                  style={{ left: pct(forecast) }}
                />
              ) : null}
              <span
                className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-brand-700 bg-white"
                style={{ left: pct(current) }}
              />
              <span
                className="absolute -translate-x-1/2"
                style={{ left: pct(target), top: '-22px' }}
              >
                <Flag className="h-5 w-5 fill-accent-400 text-accent-300" />
              </span>
            </div>
            <div className="relative mt-2 h-4 text-[10px] font-semibold text-brand-200">
              {ticks
                .filter((v) => Number.isInteger(v))
                .map((v) => (
                  <span key={v} className="absolute -translate-x-1/2" style={{ left: pct(v) }}>
                    {v.toFixed(0)}
                  </span>
                ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-sm">
              <span className="font-bold">
                {gap === 0 ? t('scale.onTrack') : t('scale.gap', { gap: (gap ?? 0).toFixed(1) })}
              </span>
              <span className="text-xs text-brand-200">{t('scale.note')}</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ScaleStat({
  label,
  value,
  dot,
  flag = false,
}: {
  label: string;
  value: number | null;
  dot?: string;
  flag?: boolean;
}) {
  return (
    <div className="rounded-2xl bg-white/10 px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand-100">
        {flag ? (
          <Flag className="h-3.5 w-3.5 fill-accent-400 text-accent-300" />
        ) : (
          <span className={cn('h-2.5 w-2.5 rounded-full', dot)} />
        )}
        {label}
      </p>
      <p className="font-display text-2xl font-extrabold">
        {value !== null ? value.toFixed(1) : '—'}
      </p>
    </div>
  );
}

function StreakCard({ t, p, locale }: { t: T; p: Progress; locale: string }) {
  const last7 = p.activity.slice(-7);
  return (
    <Card className="flex flex-col gap-3 rounded-4xl p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {t('streak.title')}
        </p>
        <span className="text-xs font-semibold text-slate-400">
          {t('streak.longest', { count: p.streak.longest })}
        </span>
      </div>
      <div className="flex items-center gap-3">
        <span
          className={cn(
            'grid h-12 w-12 place-items-center rounded-2xl',
            p.streak.current > 0
              ? 'bg-accent-100 dark:bg-accent-400/15'
              : 'bg-slate-100 dark:bg-white/10',
          )}
        >
          <Flame
            className={cn(
              'h-7 w-7',
              p.streak.current > 0
                ? 'fill-accent-400 text-accent-500'
                : 'text-slate-300 dark:text-slate-600',
            )}
          />
        </span>
        <p className="font-display text-3xl font-extrabold text-slate-900 dark:text-white">
          {t('streak.days', { count: p.streak.current })}
        </p>
      </div>
      <div className="flex justify-between gap-1">
        {last7.map((d) => {
          const day = new Date(`${d.date}T00:00:00Z`);
          // Browsers often lack Uzbek weekday names, so Uzbek uses its own short forms.
          const weekday =
            locale === 'uz'
              ? UZ_WEEKDAYS[day.getUTCDay()]
              : day.toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' }).slice(0, 2);
          const isToday = d.date === p.today;
          return (
            <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
              <span
                className={cn(
                  'grid h-7 w-7 place-items-center rounded-full',
                  d.count > 0
                    ? 'bg-accent-400 text-ink-900'
                    : isToday
                      ? 'border-2 border-dashed border-accent-400'
                      : 'bg-slate-100 dark:bg-white/10',
                )}
              >
                {d.count > 0 ? <Check className="h-4 w-4" strokeWidth={3} /> : null}
              </span>
              <span
                className={cn(
                  'text-[10px] font-bold uppercase',
                  isToday ? 'text-accent-600 dark:text-accent-300' : 'text-slate-400',
                )}
              >
                {weekday}
              </span>
            </div>
          );
        })}
      </div>
      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
        {p.streak.activeToday ? t('streak.doneToday') : t('streak.keep')}
      </p>
    </Card>
  );
}

function LevelCard({ t, p }: { t: T; p: Progress }) {
  const { level } = p;
  return (
    <Card className="flex flex-col gap-3 rounded-4xl p-5">
      <p className="text-sm font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {t('level.title')}
      </p>
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-600 text-white shadow-[0_3px_0_0_var(--color-brand-800)]">
          <Star className="h-6 w-6 fill-accent-300 text-accent-300" />
        </span>
        <div>
          <p className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            {t('level.label', { level: level.level })}
          </p>
          <p className="text-sm font-bold text-accent-600 dark:text-accent-300">{level.xp} XP</p>
        </div>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-400 transition-[width] duration-700"
          style={{ width: `${Math.round(level.progress * 100)}%` }}
        />
      </div>
      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
        {t('level.toNext', { xp: level.nextLevelXp - level.xp })}
      </p>
    </Card>
  );
}

function QuotaCard({ t, quota }: { t: T; quota: DashboardData['quota'] }) {
  const rows = [
    { label: t('quota.writing'), q: quota.checks.WRITING_CHECK },
    { label: t('quota.speaking'), q: quota.checks.SPEAKING_MOCK },
    { label: t('quota.tutor'), q: quota.checks.TUTOR_MESSAGE },
  ];
  return (
    <Card className="space-y-5 rounded-4xl p-6">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
          {t('quota.title')}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('quota.plan', { plan: quota.planName })}
        </p>
      </div>
      {rows.map(({ label, q }) => {
        const ratio = q.limit > 0 ? q.used / q.limit : 0;
        return (
          <div key={label} className="space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="font-semibold text-slate-700 dark:text-slate-200">{label}</span>
              <span className="font-bold tabular-nums text-slate-500 dark:text-slate-400">
                {q.used} / {q.limit}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
              <div
                className={cn(
                  'h-full rounded-full',
                  ratio >= 1 ? 'bg-rose-500' : ratio >= 0.75 ? 'bg-accent-400' : 'bg-brand-500',
                )}
                style={{ width: `${Math.min(100, ratio * 100)}%` }}
              />
            </div>
          </div>
        );
      })}
    </Card>
  );
}

function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return <span className="h-10 w-24" aria-hidden="true" />;
  const w = 96;
  const h = 40;
  const lo = Math.min(...values) - 0.5;
  const hi = Math.max(...values) + 0.5;
  const pts = values.map(
    (v, i) => `${(i / (values.length - 1)) * w},${h - ((v - lo) / (hi - lo)) * h}`,
  );
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-10 w-24 overflow-visible" aria-hidden="true">
      <polyline
        points={pts.join(' ')}
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
      />
    </svg>
  );
}

function Heatmap({
  days,
  lessLabel,
  moreLabel,
}: {
  days: Array<{ date: string; count: number }>;
  lessLabel: string;
  moreLabel: string;
}) {
  if (days.length === 0) return null;
  // Monday-first columns; pad the first week so rows line up with weekdays.
  const firstWeekday = (new Date(`${days[0]!.date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const cells: Array<{ date: string; count: number } | null> = [
    ...Array(firstWeekday).fill(null),
    ...days,
  ];
  const weeks: Array<typeof cells> = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const tone = (count: number) =>
    count === 0
      ? 'bg-slate-100 dark:bg-white/[0.06]'
      : count === 1
        ? 'bg-brand-200 dark:bg-brand-500/40'
        : count === 2
          ? 'bg-brand-400 dark:bg-brand-400/70'
          : 'bg-brand-600 dark:bg-brand-300';

  return (
    <div className="space-y-3">
      <div className="flex gap-1 sm:gap-1.5">
        {weeks.map((week, wi) => (
          <div key={wi} className="flex max-w-8 flex-1 flex-col gap-1 sm:gap-1.5">
            {Array.from({ length: 7 }, (_, di) => {
              const cell = week[di];
              return cell ? (
                <span
                  key={cell.date}
                  title={`${cell.date}: ${cell.count}`}
                  className={cn('aspect-square w-full rounded-[22%]', tone(cell.count))}
                />
              ) : (
                <span key={`pad-${di}`} className="aspect-square w-full" />
              );
            })}
          </div>
        ))}
      </div>
      <div className="flex items-center justify-end gap-1.5 text-xs font-semibold text-slate-500">
        {lessLabel}
        {[0, 1, 2, 3].map((c) => (
          <span key={c} className={cn('h-3 w-3 rounded-[4px]', tone(c))} />
        ))}
        {moreLabel}
      </div>
    </div>
  );
}

function RecentResults({
  t,
  data,
  base,
  locale,
}: {
  t: T;
  data: DashboardData;
  base: string;
  locale: string;
}) {
  const typeLabel: Record<string, string> = {
    WRITING_T1: 'Writing Task 1',
    WRITING_T2: 'Writing Task 2',
    SPEAKING: 'Speaking',
  };
  const rows = [
    ...data.dashboard.recentSubmissions.map((s) => ({
      id: s.id,
      date: s.createdAt,
      title: typeLabel[s.type] ?? s.type,
      href: s.type.startsWith('WRITING')
        ? `${base}/writing?submissionId=${s.id}`
        : `${base}/speaking`,
      band: s.evaluation?.overallBand ?? null,
      status: s.status,
      icon: s.type === 'SPEAKING' ? Mic : PenLine,
    })),
    ...data.dashboard.recentAttempts.map((a) => ({
      id: a.id,
      date: a.startedAt,
      title: a.test.title,
      href: `${base}/practice?slug=${a.test.slug}`,
      band: a.bandScore,
      status: 'DONE',
      icon: a.test.skill === 'LISTENING' ? Headphones : BookOpenCheck,
    })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  return (
    <Card className="space-y-4 rounded-4xl p-6">
      <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">{t('recent.title')}</h2>
      {rows.length === 0 ? (
        <div className="flex items-center gap-4 rounded-3xl bg-slate-50 p-4 dark:bg-white/[0.04]">
          <UstozOwl size={56} mood="happy" className="shrink-0" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            {t('recent.empty')}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {rows.map((row) => {
            const Icon = row.icon;
            return (
              <li key={row.id}>
                <Link href={row.href} className="flex items-center gap-3 py-3 hover:opacity-80">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-900 dark:text-white">
                      {row.title}
                    </p>
                    <p className="text-xs text-slate-500">
                      {new Date(row.date).toLocaleDateString(locale)}
                    </p>
                  </div>
                  {row.band !== null ? (
                    <span className="font-display text-lg font-extrabold tabular-nums text-brand-600 dark:text-brand-300">
                      {row.band.toFixed(1)}
                    </span>
                  ) : (
                    <Badge tone={row.status === 'FAILED' ? 'rose' : 'neutral'}>
                      {row.status === 'FAILED' ? t('recent.failed') : t('recent.processing')}
                    </Badge>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <div className="animate-pulse space-y-6" aria-busy="true">
      <div className="h-9 w-64 rounded-xl bg-slate-200 dark:bg-white/10" />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="h-64 rounded-4xl bg-slate-200 lg:col-span-2 dark:bg-white/10" />
        <div className="h-64 rounded-4xl bg-slate-200 dark:bg-white/10" />
      </div>
      <div className="h-72 rounded-4xl bg-slate-200 dark:bg-white/10" />
    </div>
  );
}
