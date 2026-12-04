'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button, Card } from '@goprep/ui';
import { apiFetch } from '@/lib/api-client';

export default function OnboardingPage() {
  const { locale } = useParams<{ locale: string }>();
  const router = useRouter();
  const t = useTranslations('onboarding');
  const tCommon = useTranslations('common');

  const [targetBand, setTargetBand] = useState(7.0);
  const [examDate, setExamDate] = useState('');
  const [testType, setTestType] = useState<'ACADEMIC' | 'GENERAL_TRAINING'>('ACADEMIC');
  const [level, setLevel] = useState('B1');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/users/me/onboarding', {
        method: 'PATCH',
        body: JSON.stringify({
          targetBand,
          examDate: examDate ? new Date(examDate).toISOString() : null,
          testType,
          level,
          locale,
        }),
      });
      router.push(`/${locale}/dashboard`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save onboarding');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg py-6">
      <Card className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold">{t('title')}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">{t('subtitle')}</p>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="targetBand" className="text-sm font-medium">
              {t('targetBand')}:{' '}
              <span className="font-bold text-brand-600">{targetBand.toFixed(1)}</span>
            </label>
            <input
              id="targetBand"
              type="range"
              min="5.0"
              max="9.0"
              step="0.5"
              value={targetBand}
              onChange={(e) => setTargetBand(Number(e.target.value))}
              className="w-full"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="testType" className="text-sm font-medium">
              {t('testType')}
            </label>
            <select
              id="testType"
              value={testType}
              onChange={(e) => setTestType(e.target.value as 'ACADEMIC' | 'GENERAL_TRAINING')}
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700"
            >
              <option value="ACADEMIC">Academic</option>
              <option value="GENERAL_TRAINING">General Training</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="level" className="text-sm font-medium">
              {t('level')}
            </label>
            <select
              id="level"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700"
            >
              <option value="A2">A2 (Elementary)</option>
              <option value="B1">B1 (Intermediate)</option>
              <option value="B2">B2 (Upper-Intermediate)</option>
              <option value="C1">C1 (Advanced)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="examDate" className="text-sm font-medium">
              {t('examDate')}
            </label>
            <input
              id="examDate"
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700"
            />
          </div>

          {error && <p className="text-xs text-rose-600">{error}</p>}

          <Button type="submit" className="w-full" disabled={saving}>
            {saving ? tCommon('loading') : t('submit')}
          </Button>
        </form>
      </Card>
    </div>
  );
}
