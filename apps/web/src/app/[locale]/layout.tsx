import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { LegalDisclaimer } from '@goprep/ui';
import { Navbar } from '@/components/Navbar';
import { routing } from '@/i18n/routing';
import '../globals.css';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const safeLocale = routing.locales.includes(locale as 'uz' | 'ru' | 'en') ? locale : 'uz';
  const t = await getTranslations({ locale: safeLocale });
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://goprep.uz').replace(/\/$/, '');

  return {
    title: {
      default: `${t('brand')} — ${t('hero.badge')}`,
      template: `%s | ${t('brand')}`,
    },
    description: t('hero.subtitle'),
    metadataBase: new URL(baseUrl),
    alternates: {
      canonical: `${baseUrl}/${safeLocale}`,
      languages: {
        uz: `${baseUrl}/uz`,
        ru: `${baseUrl}/ru`,
        en: `${baseUrl}/en`,
      },
    },
    openGraph: {
      title: `${t('brand')} — ${t('hero.title')}`,
      description: t('hero.subtitle'),
      type: 'website',
      locale: safeLocale === 'uz' ? 'uz_UZ' : safeLocale === 'ru' ? 'ru_RU' : 'en_US',
      siteName: t('brand'),
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!routing.locales.includes(locale as 'uz' | 'ru' | 'en')) {
    notFound();
  }

  const messages = await getMessages();

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var cs=localStorage.getItem("color-scheme");if(cs==="light"||cs==="dark"){document.querySelector('meta[name="color-scheme"]').content=cs;if(cs==="dark")document.documentElement.classList.add("dark");}}catch(e){}`,
          }}
        />
      </head>
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        <NextIntlClientProvider messages={messages}>
          <Navbar locale={locale} />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-10">{children}</main>
          <footer className="border-t border-slate-200/80 bg-white/60 py-6 print:hidden dark:border-slate-800 dark:bg-slate-950/60">
            <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                © {new Date().getFullYear()} GoPrep.uz
              </span>
              <LegalDisclaimer />
            </div>
          </footer>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
