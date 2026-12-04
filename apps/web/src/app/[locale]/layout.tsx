import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { Inter, Onest } from 'next/font/google';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { routing } from '@/i18n/routing';
import '../globals.css';

const body = Inter({
  subsets: ['latin', 'latin-ext', 'cyrillic'],
  variable: '--font-body',
  display: 'swap',
});
const heading = Onest({
  subsets: ['latin', 'latin-ext', 'cyrillic'],
  weight: ['600', '700', '800'],
  variable: '--font-heading',
  display: 'swap',
});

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
    <html lang={locale} suppressHydrationWarning className={`${body.variable} ${heading.variable}`}>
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
          <main className="flex-1">{children}</main>
          <Footer locale={locale} />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
