'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Badge, BandPill, Card } from '@goprep/ui';
import { AI_SCORE_DISCLAIMER } from '@goprep/shared';
import { apiFetch, getAuthToken } from '@/lib/api-client';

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
    streakDays: number;
    weakAreas: string[];
    recentSubmissions: Array<{
      id: string;
      type: string;
      status: string;
      createdAt: string;
      evaluation?: { overallBand: number } | null;
    }>;
  };
}

export default function DashboardPage() {
  const { locale } = useParams<{ locale: string }>();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!getAuthToken()) {
      setError('Kabinetni ko‘rish uchun tizimga kiring.');
      return;
    }
    apiFetch<DashboardData>('/users/me')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Yuklashda xato'));
  }, []);

  if (error) {
    return (
      <Card className="mx-auto max-w-md space-y-3 text-center">
        <p className="text-sm text-slate-600 dark:text-slate-300">{error}</p>
        <Link
          href={`/${locale}/auth`}
          className="inline-flex rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white"
        >
          Kirish / Ro‘yxatdan o‘tish
        </Link>
      </Card>
    );
  }

  if (!data) {
    return <p className="text-sm text-slate-500">Kabinet yuklanmoqda...</p>;
  }

  const bands = data.dashboard.estimatedBands;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Salom, {data.user?.name}</h1>
          <p className="text-sm text-slate-500">
            Target Band: {data.user?.profile?.targetBand ?? 7.0} · Tarif: {data.quota.planName} · Streak:{' '}
            {data.dashboard.streakDays} kun
          </p>
        </div>
        {bands.overall !== null && <BandPill band={bands.overall} label="Overall" />}
      </div>

      {/* 4 Skill Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(['listening', 'reading', 'writing', 'speaking'] as const).map((skill) => (
          <Card key={skill} className="space-y-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {skill}
            </span>
            <p className="text-3xl font-extrabold text-teal-600 dark:text-teal-400">
              {bands[skill] !== null ? bands[skill]!.toFixed(1) : '—'}
            </p>
          </Card>
        ))}
      </div>

      {/* Quota + Weak Areas */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-base font-bold">Haftalik kvota ({data.quota.planName})</h2>
          <div className="space-y-2 text-sm">
            <p>
              Writing tekshiruv: {data.quota.checks.WRITING_CHECK.used} /{' '}
              {data.quota.checks.WRITING_CHECK.limit}
            </p>
            <p>
              Speaking mock: {data.quota.checks.SPEAKING_MOCK.used} /{' '}
              {data.quota.checks.SPEAKING_MOCK.limit}
            </p>
            <p>
              Ustoz AI xabarlari: {data.quota.checks.TUTOR_MESSAGE.used} /{' '}
              {data.quota.checks.TUTOR_MESSAGE.limit}
            </p>
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-base font-bold">Kuchaytirish kerak bo‘lgan yo‘nalishlar</h2>
          <div className="flex flex-wrap gap-2">
            {data.dashboard.weakAreas.length > 0 ? (
              data.dashboard.weakAreas.map((area) => (
                <Badge key={area} tone="amber">
                  {area}
                </Badge>
              ))
            ) : (
              <p className="text-sm text-slate-500">
                Barcha mashqlarni bajarganingizdan so‘ng zaif tomonlar shu yerda ko‘rinadi.
              </p>
            )}
          </div>
          <p className="text-xs text-slate-500">{AI_SCORE_DISCLAIMER}</p>
        </Card>
      </div>

      {/* History */}
      <Card className="space-y-3">
        <h2 className="text-base font-bold">Oxirgi topshiriqlar</h2>
        {data.dashboard.recentSubmissions.length === 0 ? (
          <p className="text-sm text-slate-500">Hali Writing yoki Speaking topshirilmagan.</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {data.dashboard.recentSubmissions.map((sub) => (
              <div key={sub.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <span className="font-semibold">{sub.type}</span>{' '}
                  <Badge tone={sub.status === 'DONE' ? 'emerald' : sub.status === 'FAILED' ? 'rose' : 'neutral'}>
                    {sub.status}
                  </Badge>
                </div>
                <span className="font-bold tabular-nums">
                  {sub.evaluation ? `Band ${sub.evaluation.overallBand.toFixed(1)}` : '—'}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
