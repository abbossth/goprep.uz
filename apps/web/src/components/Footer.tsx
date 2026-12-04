import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { LegalDisclaimer } from '@goprep/ui';
import { Logo } from '@/components/brand/UstozOwl';

const LOCALES = [
  { code: 'uz', label: 'O‘zbekcha' },
  { code: 'ru', label: 'Русский' },
  { code: 'en', label: 'English' },
] as const;

export async function Footer({ locale }: { locale: string }) {
  const t = await getTranslations();
  const product = [
    { href: `/${locale}/speaking`, label: t('nav.speaking') },
    { href: `/${locale}/writing`, label: t('nav.writing') },
    { href: `/${locale}/practice`, label: t('nav.practice') },
    { href: `/${locale}/tutor`, label: t('nav.tutor') },
  ];

  return (
    <footer className="border-t border-slate-200/80 bg-white print:hidden dark:border-white/[0.07] dark:bg-ink-900">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 md:grid-cols-[1.6fr_1fr_1fr]">
        <div className="space-y-4">
          <Logo />
          <p className="max-w-xs text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {t('landing.footer.tagline')}
          </p>
        </div>
        <nav aria-label={t('landing.footer.product')} className="space-y-3">
          <p className="text-sm font-bold text-slate-900 dark:text-white">
            {t('landing.footer.product')}
          </p>
          <ul className="space-y-2 text-sm">
            {product.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="text-slate-600 hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-300"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label={t('landing.footer.language')} className="space-y-3">
          <p className="text-sm font-bold text-slate-900 dark:text-white">
            {t('landing.footer.language')}
          </p>
          <ul className="space-y-2 text-sm">
            {LOCALES.map((l) => (
              <li key={l.code}>
                <Link
                  href={`/${l.code}`}
                  hrefLang={l.code}
                  className={
                    l.code === locale
                      ? 'font-semibold text-brand-600 dark:text-brand-300'
                      : 'text-slate-600 hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-300'
                  }
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="border-t border-slate-200/80 dark:border-white/[0.07]">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm text-slate-500 dark:text-slate-400">
            © {new Date().getFullYear()} GoPrep.uz · {t('landing.footer.rights')}
          </span>
          <LegalDisclaimer className="max-w-xl sm:text-right" />
        </div>
      </div>
    </footer>
  );
}
