import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Badge, Card } from '@goprep/ui';
import { CheckCircle2, Mic, PenTool, BookOpen, MessageSquare } from 'lucide-react';

export default async function LandingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations();

  return (
    <div className="space-y-16">
      {/* Hero */}
      <section className="rounded-3xl border border-teal-200/70 bg-gradient-to-br from-teal-50 via-white to-sky-50 p-6 sm:p-12 dark:border-teal-900/60 dark:from-slate-900 dark:via-slate-950 dark:to-teal-950/40">
        <div className="max-w-3xl space-y-5">
          <Badge tone="teal">{t('hero.badge')}</Badge>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 sm:text-5xl dark:text-white">
            {t('hero.title')}
          </h1>
          <p className="text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
            {t('hero.subtitle')}
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href={`/${locale}/auth`}
              className="inline-flex h-12 items-center justify-center rounded-xl bg-teal-600 px-6 text-base font-semibold text-white shadow-sm hover:bg-teal-700 dark:bg-teal-500 dark:text-slate-950"
            >
              {t('hero.ctaPrimary')}
            </Link>
            <Link
              href={`/${locale}/writing`}
              className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-6 text-base font-semibold text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
            >
              {t('hero.ctaSecondary')}
            </Link>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('disclaimer')}</p>
        </div>
      </section>

      {/* How It Works */}
      <section className="space-y-6">
        <h2 className="text-2xl font-bold tracking-tight">{t('howItWorks.title')}</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="space-y-2">
            <h3 className="text-base font-bold">{t('howItWorks.step1Title')}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">{t('howItWorks.step1Desc')}</p>
          </Card>
          <Card className="space-y-2">
            <h3 className="text-base font-bold">{t('howItWorks.step2Title')}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">{t('howItWorks.step2Desc')}</p>
          </Card>
          <Card className="space-y-2">
            <h3 className="text-base font-bold">{t('howItWorks.step3Title')}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">{t('howItWorks.step3Desc')}</p>
          </Card>
        </div>
      </section>

      {/* Features */}
      <section className="space-y-6">
        <h2 className="text-2xl font-bold tracking-tight">{t('features.title')}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="flex items-start gap-3">
            <PenTool className="mt-0.5 h-5 w-5 shrink-0 text-teal-600 dark:text-teal-400" />
            <p className="text-sm font-medium">{t('features.f1')}</p>
          </Card>
          <Card className="flex items-start gap-3">
            <Mic className="mt-0.5 h-5 w-5 shrink-0 text-teal-600 dark:text-teal-400" />
            <p className="text-sm font-medium">{t('features.f2')}</p>
          </Card>
          <Card className="flex items-start gap-3">
            <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-teal-600 dark:text-teal-400" />
            <p className="text-sm font-medium">{t('features.f3')}</p>
          </Card>
          <Card className="flex items-start gap-3">
            <MessageSquare className="mt-0.5 h-5 w-5 shrink-0 text-teal-600 dark:text-teal-400" />
            <p className="text-sm font-medium">{t('features.f4')}</p>
          </Card>
        </div>
      </section>

      {/* Pricing Preview */}
      <section className="space-y-6">
        <h2 className="text-2xl font-bold tracking-tight">{t('pricing.title')}</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="space-y-3">
            <h3 className="text-lg font-bold">{t('pricing.freeTitle')}</h3>
            <p className="text-2xl font-extrabold text-teal-600 dark:text-teal-400">
              {t('pricing.freePrice')}
            </p>
            <p className="text-sm text-slate-600 dark:text-slate-300">{t('pricing.freeDesc')}</p>
          </Card>
          <Card className="space-y-3 border-teal-500/60">
            <h3 className="text-lg font-bold">{t('pricing.proTitle')}</h3>
            <p className="text-2xl font-extrabold text-teal-600 dark:text-teal-400">
              {t('pricing.proPrice')}
            </p>
            <p className="text-sm text-slate-600 dark:text-slate-300">{t('pricing.proDesc')}</p>
          </Card>
        </div>
      </section>

      {/* Testimonials Placeholder & FAQ */}
      <section className="grid gap-6 md:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-xl font-bold">{t('faq.title')}</h2>
          <div className="space-y-2 text-sm">
            <p className="font-semibold">{t('faq.q1')}</p>
            <p className="text-slate-600 dark:text-slate-300">{t('faq.a1')}</p>
          </div>
          <div className="space-y-2 pt-2 text-sm">
            <p className="font-semibold">{t('faq.q2')}</p>
            <p className="text-slate-600 dark:text-slate-300">{t('faq.a2')}</p>
          </div>
        </Card>

        <Card className="space-y-3">
          <Badge tone="neutral">Student Stories (Placeholder)</Badge>
          <blockquote className="text-sm italic text-slate-700 dark:text-slate-300">
            &ldquo;Writing Task 2 da 5.5 dan 7.0 ga ko‘tarilishimga Ustoz AI ning o‘zbekcha tushuntirishlari va har bir gap bo‘yicha tuzatishlari juda yordam berdi.&rdquo;
          </blockquote>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <CheckCircle2 className="h-4 w-4 text-teal-600" />
            <span>Aziza R., Toshkent — Target Band 7.5 (Sample Testimonial)</span>
          </div>
        </Card>
      </section>
    </div>
  );
}
