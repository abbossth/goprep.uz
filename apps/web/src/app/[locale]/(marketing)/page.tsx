import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Badge, Card, ProgressRing, buttonClass, cn } from '@goprep/ui';
import {
  ArrowRight,
  AudioLines,
  BookOpenCheck,
  Brain,
  CalendarCheck,
  Check,
  ChevronDown,
  Flame,
  Gamepad2,
  Languages,
  Mic,
  PenLine,
  Sparkles,
} from 'lucide-react';
import { UstozOwl } from '@/components/brand/UstozOwl';

type Point = { title: string; desc: string };
type Qa = { q: string; a: string };

export default async function LandingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations('landing');
  const signUp = `/${locale}/auth`;

  return (
    <div className="overflow-x-clip">
      <Hero t={t} signUp={signUp} />
      <Features t={t} />
      <UstozShowcase t={t} tutorHref={`/${locale}/tutor`} />
      <Steps t={t} />
      <Pricing t={t} signUp={signUp} />
      <Faq t={t} />
      <FinalCta t={t} signUp={signUp} />
    </div>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<'landing'>>>;

/* ------------------------------------------------------------------ */

function Hero({ t, signUp }: { t: T; signUp: string }) {
  const trust = t.raw('hero.trust') as string[];
  return (
    <section className="relative">
      <div className="bg-girih pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_70%)]" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-brand-400/20 blur-3xl dark:bg-brand-500/20" />

      <div className="relative mx-auto grid max-w-6xl grid-cols-1 items-center gap-14 px-4 pb-20 pt-12 sm:pt-20 lg:grid-cols-[1.05fr_1fr] lg:gap-10 lg:pb-28">
        <div className="space-y-7">
          <div className="animate-fade-up">
            <Badge tone="brand" className="gap-1.5 px-3 py-1 text-[13px]">
              <Sparkles className="h-3.5 w-3.5" />
              {t('hero.badge')}
            </Badge>
          </div>
          <h1
            className="animate-fade-up text-[2.6rem] font-extrabold leading-[1.05] text-slate-950 sm:text-[3.5rem] dark:text-white"
            style={{ animationDelay: '80ms' }}
          >
            {t.rich('hero.title', {
              hl: (chunks) => (
                <span className="relative whitespace-nowrap text-brand-600 dark:text-brand-400">
                  {chunks}
                  <svg
                    viewBox="0 0 200 12"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="absolute -bottom-1.5 left-0 h-3 w-full text-accent-400"
                  >
                    <path
                      d="M2 9 Q100 -1 198 7"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="4"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              ),
            })}
          </h1>
          <p
            className="animate-fade-up max-w-xl text-lg leading-relaxed text-slate-600 dark:text-slate-300"
            style={{ animationDelay: '160ms' }}
          >
            {t('hero.subtitle')}
          </p>
          <div className="animate-fade-up flex flex-wrap gap-3" style={{ animationDelay: '240ms' }}>
            <Link href={signUp} className={buttonClass('primary', 'lg')}>
              {t('hero.ctaPrimary')}
              <ArrowRight className="h-5 w-5" />
            </Link>
            <a href="#ustoz" className={buttonClass('outline', 'lg')}>
              <UstozOwl size={26} mood="happy" />
              {t('hero.ctaSecondary')}
            </a>
          </div>
          <ul
            className="animate-fade-up flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-slate-600 dark:text-slate-400"
            style={{ animationDelay: '320ms' }}
          >
            {trust.map((item) => (
              <li key={item} className="flex items-center gap-1.5">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <HeroVisual t={t} />
      </div>
    </section>
  );
}

function HeroVisual({ t }: { t: T }) {
  const tasks = t.raw('hero.card.tasks') as string[];
  const skills = [
    { k: 'L', v: 7.0, c: 'bg-sky-500' },
    { k: 'R', v: 6.5, c: 'bg-violet-500' },
    { k: 'W', v: 6.0, c: 'bg-accent-400' },
    { k: 'S', v: 6.5, c: 'bg-emerald-500' },
  ];
  return (
    <div
      className="animate-fade-up relative mx-auto w-full max-w-md lg:max-w-none"
      style={{ animationDelay: '200ms' }}
    >
      {/* main progress card */}
      <Card className="relative space-y-5 rounded-4xl p-6 sm:p-7">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t('hero.card.examIn')}
            </p>
            <p className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
              {t('hero.card.days', { count: 46 })}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-50 px-3 py-1.5 text-sm font-bold text-accent-700 ring-1 ring-accent-200 dark:bg-accent-400/15 dark:text-accent-200 dark:ring-accent-400/30">
            <Flame className="h-4 w-4 fill-accent-400 text-accent-500" />
            {t('hero.card.streak', { count: 12 })}
          </span>
        </div>

        <div className="flex items-center gap-5">
          <ProgressRing value={6.5 / 9} size={112} stroke={11}>
            <div className="text-center leading-none">
              <div className="font-display text-3xl font-extrabold text-slate-900 dark:text-white">
                6.5
              </div>
              <div className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {t('hero.card.forecast')}
              </div>
            </div>
          </ProgressRing>
          <div className="flex-1 space-y-2.5">
            {skills.map((s) => (
              <div key={s.k} className="flex items-center gap-2.5">
                <span className="w-4 text-xs font-bold text-slate-500">{s.k}</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                  <div
                    className={cn('h-full rounded-full', s.c)}
                    style={{ width: `${(s.v / 9) * 100}%` }}
                  />
                </div>
                <span className="w-7 text-right text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">
                  {s.v.toFixed(1)}
                </span>
              </div>
            ))}
            <p className="pt-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t('hero.card.target')}:{' '}
              <span className="text-brand-600 dark:text-brand-400">7.5</span>
            </p>
          </div>
        </div>

        <div className="rounded-3xl bg-slate-50 p-4 dark:bg-white/[0.04]">
          <p className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <CalendarCheck className="h-4 w-4 text-brand-600 dark:text-brand-400" />
            {t('hero.card.today')}
          </p>
          <ul className="space-y-2">
            {tasks.map((task, i) => (
              <li
                key={task}
                className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300"
              >
                <span
                  className={cn(
                    'grid h-5 w-5 shrink-0 place-items-center rounded-md border-2',
                    i === 0
                      ? 'border-emerald-500 bg-emerald-500 text-white'
                      : 'border-slate-300 dark:border-white/20',
                  )}
                >
                  {i === 0 ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
                </span>
                <span
                  className={
                    i === 0 ? 'text-slate-400 line-through dark:text-slate-500' : undefined
                  }
                >
                  {task}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Card>

      {/* floating writing chip */}
      <div className="absolute -left-3 -top-7 hidden animate-float-slow sm:block lg:-left-8">
        <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-xl shadow-slate-900/10 dark:border-white/10 dark:bg-ink-700">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-accent-100 text-accent-700 dark:bg-accent-400/20 dark:text-accent-200">
            <PenLine className="h-4 w-4" />
          </span>
          <div className="leading-tight">
            <p className="text-[11px] font-semibold text-slate-500">{t('hero.card.writingChip')}</p>
            <p className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
              Band 7.0
            </p>
          </div>
        </div>
      </div>

      {/* Ustoz with speech bubble */}
      <div className="absolute -bottom-20 -right-2 flex items-end gap-2 sm:-right-6">
        <div className="mb-3 hidden max-w-[240px] rounded-2xl rounded-br-md bg-brand-600 px-4 py-3 text-sm font-medium leading-snug text-white shadow-xl shadow-brand-900/20 sm:block">
          {t('hero.card.bubble')}
        </div>
        <UstozOwl
          size={112}
          mood="talking"
          className="animate-float text-slate-900 drop-shadow-xl dark:text-black"
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function SectionHeading({
  eyebrow,
  title,
  subtitle,
  className,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  className?: string;
}) {
  return (
    <div className={cn('mx-auto max-w-2xl space-y-3 text-center', className)}>
      {eyebrow ? (
        <p className="text-sm font-bold uppercase tracking-[0.14em] text-brand-600 dark:text-brand-400">
          {eyebrow}
        </p>
      ) : null}
      <h2 className="text-3xl font-extrabold text-slate-950 sm:text-[2.6rem] sm:leading-tight dark:text-white">
        {title}
      </h2>
      {subtitle ? <p className="text-lg text-slate-600 dark:text-slate-400">{subtitle}</p> : null}
    </div>
  );
}

function Features({ t }: { t: T }) {
  const items = [
    {
      key: 'speaking',
      icon: Mic,
      tone: 'bg-brand-600 text-white',
      span: 'lg:col-span-2',
      soon: false,
    },
    { key: 'writing', icon: PenLine, tone: 'bg-accent-400 text-ink-900', span: '', soon: false },
    { key: 'mocks', icon: BookOpenCheck, tone: 'bg-sky-500 text-white', span: '', soon: false },
    { key: 'plan', icon: CalendarCheck, tone: 'bg-emerald-500 text-white', span: '', soon: false },
    { key: 'vocab', icon: Languages, tone: 'bg-violet-500 text-white', span: '', soon: true },
    {
      key: 'games',
      icon: Gamepad2,
      tone: 'bg-rose-500 text-white',
      span: 'lg:col-span-3',
      soon: true,
    },
  ] as const;

  return (
    <section id="features" className="scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl space-y-14 px-4">
        <SectionHeading
          eyebrow={t('features.eyebrow')}
          title={t('features.title')}
          subtitle={t('features.subtitle')}
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map(({ key, icon: Icon, tone, span, soon }) => (
            <Card
              key={key}
              className={cn(
                'group relative flex flex-col gap-4 overflow-hidden rounded-4xl p-6 transition-transform duration-300 hover:-translate-y-1',
                span,
              )}
            >
              <div className="flex items-start justify-between">
                <span
                  className={cn('grid h-12 w-12 place-items-center rounded-2xl shadow-sm', tone)}
                >
                  <Icon className="h-6 w-6" />
                </span>
                {soon ? <Badge tone="accent">{t('features.soon')}</Badge> : null}
              </div>
              <div className="space-y-1.5">
                <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
                  {t(`features.items.${key}.title`)}
                </h3>
                <p className="leading-relaxed text-slate-600 dark:text-slate-400">
                  {t(`features.items.${key}.desc`)}
                </p>
              </div>
              {key === 'speaking' ? <SpeakingMini /> : null}
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}

function SpeakingMini() {
  const criteria = [
    ['Fluency', '7.0'],
    ['Lexical', '6.5'],
    ['Grammar', '6.5'],
    ['Pronunciation', '7.0'],
  ];
  return (
    <div className="mt-auto flex flex-wrap items-center gap-4 rounded-3xl bg-brand-50 p-4 dark:bg-brand-500/10">
      <div className="flex h-10 items-center gap-1" aria-hidden="true">
        {[0.5, 0.9, 0.6, 1, 0.7, 0.4, 0.8, 0.55, 0.95, 0.5, 0.7, 0.35].map((h, i) => (
          <span
            key={i}
            className="w-1.5 animate-wave rounded-full bg-brand-500"
            style={{ height: `${h * 100}%`, animationDelay: `${i * 90}ms` }}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {criteria.map(([k, v]) => (
          <span
            key={k}
            className="rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-700 shadow-sm dark:bg-ink-700 dark:text-slate-200"
          >
            {k} <span className="text-brand-600 dark:text-brand-400">{v}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function UstozShowcase({ t, tutorHref }: { t: T; tutorHref: string }) {
  const points = t.raw('ustoz.points') as Point[];
  const icons = [AudioLines, Languages, Brain];
  return (
    <section id="ustoz" className="scroll-mt-24 px-3 sm:px-4">
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2.5rem] bg-ink-900 px-6 py-16 text-white ring-1 ring-white/10 sm:px-12 sm:py-20 dark:bg-ink-800">
        <div className="bg-girih pointer-events-none absolute inset-0 opacity-60" />
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-brand-500/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 h-96 w-96 rounded-full bg-accent-400/15 blur-3xl" />

        <div className="relative grid grid-cols-1 items-center gap-12 lg:grid-cols-2">
          <div className="space-y-8">
            <div className="space-y-4">
              <p className="text-sm font-bold uppercase tracking-[0.14em] text-accent-300">
                {t('ustoz.eyebrow')}
              </p>
              <h2 className="text-3xl font-extrabold leading-tight sm:text-5xl">
                {t('ustoz.title')}
              </h2>
              <p className="max-w-lg text-lg leading-relaxed text-slate-300">
                {t('ustoz.subtitle')}
              </p>
            </div>
            <ul className="space-y-5">
              {points.map((p, i) => {
                const Icon = icons[i] ?? Sparkles;
                return (
                  <li key={p.title} className="flex gap-4">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/10 text-accent-300 ring-1 ring-white/10">
                      <Icon className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="font-bold">{p.title}</p>
                      <p className="text-slate-400">{p.desc}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <Link href={tutorHref} className={buttonClass('accent', 'lg')}>
              {t('ustoz.cta')}
              <ArrowRight className="h-5 w-5" />
            </Link>
          </div>

          <div className="relative mx-auto w-full max-w-md">
            <div className="rounded-[2rem] border border-white/10 bg-white/[0.06] p-5 shadow-2xl backdrop-blur-sm">
              <div className="flex items-center gap-3 border-b border-white/10 pb-4">
                <div className="grid h-14 w-14 place-items-center rounded-2xl bg-brand-500/25">
                  <UstozOwl size={46} mood="talking" className="text-black" />
                </div>
                <div>
                  <p className="font-display font-extrabold">Ustoz AI</p>
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    {t('ustoz.chat.label')}
                  </p>
                </div>
              </div>

              <div className="space-y-3 py-5 text-[15px] leading-snug">
                <div className="max-w-[85%] rounded-2xl rounded-tl-md bg-white/10 px-4 py-3">
                  {t('ustoz.chat.q')}
                </div>
                <div className="ml-auto flex max-w-[85%] items-start gap-2 rounded-2xl rounded-tr-md bg-brand-600 px-4 py-3">
                  <Mic className="mt-0.5 h-4 w-4 shrink-0 opacity-80" />
                  <span>{t('ustoz.chat.a')}</span>
                </div>
                <div className="max-w-[90%] rounded-2xl rounded-tl-md bg-accent-400/15 px-4 py-3 text-accent-100 ring-1 ring-accent-300/25">
                  <Sparkles className="mb-1 h-4 w-4 text-accent-300" />
                  {t('ustoz.chat.tip')}
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-2xl bg-white/[0.07] p-3">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-accent-400 text-ink-900 shadow-[0_0_0_6px_rgba(255,166,32,0.2)]">
                  <Mic className="h-5 w-5" />
                </span>
                <div
                  className="flex h-8 min-w-0 flex-1 items-center gap-[3px] overflow-hidden"
                  aria-hidden="true"
                >
                  {Array.from({ length: 28 }, (_, i) => (
                    <span
                      key={i}
                      className="w-1 min-w-0.5 flex-1 animate-wave rounded-full bg-white/60"
                      style={{
                        height: `${30 + ((i * 37) % 70)}%`,
                        animationDelay: `${(i % 7) * 120}ms`,
                      }}
                    />
                  ))}
                </div>
                <span className="hidden text-xs font-semibold text-slate-300 sm:inline">
                  {t('ustoz.chat.listening')}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

function Steps({ t }: { t: T }) {
  const steps = t.raw('steps.items') as Point[];
  return (
    <section className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl space-y-14 px-4">
        <SectionHeading title={t('steps.title')} />
        <ol className="grid gap-6 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title} className="relative">
              <Card className="h-full space-y-3 rounded-4xl p-7">
                <span className="font-display grid h-12 w-12 place-items-center rounded-2xl bg-brand-600 text-xl font-extrabold text-white shadow-[0_3px_0_0_var(--color-brand-800)]">
                  {i + 1}
                </span>
                <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">{s.title}</h3>
                <p className="leading-relaxed text-slate-600 dark:text-slate-400">{s.desc}</p>
              </Card>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Pricing({ t, signUp }: { t: T; signUp: string }) {
  const plans = (['free', 'pro'] as const).map((key) => ({
    key,
    name: t(`pricing.${key}.name`),
    price: t(`pricing.${key}.price`),
    features: t.raw(`pricing.${key}.features`) as string[],
    cta: t(`pricing.${key}.cta`),
  }));
  return (
    <section id="pricing" className="scroll-mt-24 bg-white py-20 sm:py-28 dark:bg-ink-800/50">
      <div className="mx-auto max-w-4xl space-y-14 px-4">
        <SectionHeading title={t('pricing.title')} subtitle={t('pricing.subtitle')} />
        <div className="grid gap-6 md:grid-cols-2">
          {plans.map((plan) => {
            const pro = plan.key === 'pro';
            return (
              <div
                key={plan.key}
                className={cn(
                  'relative flex flex-col gap-6 rounded-4xl p-7 sm:p-8',
                  pro
                    ? 'bg-gradient-to-br from-brand-600 to-brand-800 text-white shadow-2xl shadow-brand-900/25'
                    : 'border border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-ink-800',
                )}
              >
                {pro ? (
                  <span className="absolute -top-3 right-7 rounded-full bg-accent-400 px-3 py-1 text-xs font-extrabold text-ink-900 shadow">
                    {t('pricing.popular')}
                  </span>
                ) : null}
                <div className="space-y-2">
                  <p
                    className={cn(
                      'text-lg font-bold',
                      pro ? 'text-brand-100' : 'text-slate-600 dark:text-slate-300',
                    )}
                  >
                    {plan.name}
                  </p>
                  <p className="font-display text-4xl font-extrabold">
                    {plan.price}
                    <span
                      className={cn(
                        'ml-1 text-base font-semibold',
                        pro ? 'text-brand-200' : 'text-slate-500',
                      )}
                    >
                      {t('pricing.perMonth')}
                    </span>
                  </p>
                </div>
                <ul className="flex-1 space-y-3">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2.5">
                      <span
                        className={cn(
                          'mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full',
                          pro
                            ? 'bg-white/20 text-white'
                            : 'bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-200',
                        )}
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={3} />
                      </span>
                      <span
                        className={pro ? 'text-brand-50' : 'text-slate-700 dark:text-slate-300'}
                      >
                        {f}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="space-y-2">
                  <Link
                    href={signUp}
                    className={buttonClass(pro ? 'accent' : 'secondary', 'lg', 'w-full')}
                  >
                    {plan.cta}
                  </Link>
                  {pro ? (
                    <p className="text-center text-xs text-brand-200">{t('pricing.pro.note')}</p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Faq({ t }: { t: T }) {
  const items = t.raw('faq.items') as Qa[];
  return (
    <section id="faq" className="scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto max-w-3xl space-y-12 px-4">
        <SectionHeading title={t('faq.title')} />
        <div className="space-y-3">
          {items.map((item) => (
            <details
              key={item.q}
              className="group rounded-3xl border border-slate-200 bg-white px-6 py-5 open:shadow-lg open:shadow-slate-900/5 dark:border-white/10 dark:bg-ink-800"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-bold text-slate-900 dark:text-white [&::-webkit-details-marker]:hidden">
                {item.q}
                <ChevronDown className="h-5 w-5 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
              </summary>
              <p className="pt-3 leading-relaxed text-slate-600 dark:text-slate-400">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCta({ t, signUp }: { t: T; signUp: string }) {
  return (
    <section className="px-3 pb-20 sm:px-4 sm:pb-28">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 px-6 py-14 text-white sm:px-14">
        <div className="bg-girih pointer-events-none absolute inset-0 opacity-40 mix-blend-overlay" />
        <div className="relative flex flex-col items-center gap-8 text-center md:flex-row md:text-left">
          <UstozOwl size={140} mood="happy" className="shrink-0 animate-float text-black" />
          <div className="flex-1 space-y-3">
            <h2 className="text-3xl font-extrabold sm:text-4xl">{t('cta.title')}</h2>
            <p className="text-lg text-brand-100">{t('cta.subtitle')}</p>
          </div>
          <Link href={signUp} className={buttonClass('accent', 'lg')}>
            {t('cta.button')}
            <ArrowRight className="h-5 w-5" />
          </Link>
        </div>
      </div>
    </section>
  );
}
