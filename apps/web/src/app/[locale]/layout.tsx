import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { LegalDisclaimer } from '@goprep/ui';
import { Navbar } from '@/components/Navbar';
import { routing } from '@/i18n/routing';
import '../globals.css';

export const metadata: Metadata = {
  title: {
    default: 'GoPrep.uz — O‘zbekiston uchun AI IELTS tayyorgarlik platformasi',
    template: '%s | GoPrep.uz',
  },
  description:
    'Realistik IELTS mock testlar, Writing va Speaking uchun tezkor AI baholash, hamda o‘zbek tilida tushuntiruvchi Ustoz AI.',
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://goprep.uz'),
  openGraph: {
    title: 'GoPrep.uz — AI IELTS Preparation Platform',
    description:
      'Practice IELTS Writing, Speaking, Reading and Listening with instant AI feedback tailored for Uzbekistan.',
    type: 'website',
    locale: 'uz_UZ',
    siteName: 'GoPrep.uz',
  },
};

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
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-10">
            {children}
          </main>
          <footer className="border-t border-slate-200/80 bg-white/60 py-6 dark:border-slate-800 dark:bg-slate-950/60">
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
