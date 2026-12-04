'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState, type FormEvent } from 'react';
import { Check, Flame, Sparkles, Trophy } from 'lucide-react';
import { buttonClass, Card, cn } from '@goprep/ui';
import { effectiveStreak, levelForXp } from '@goprep/shared/progress';
import { apiFetch } from '@/lib/api-client';

interface Profile {
  targetBand: number;
  examDate: string | null;
  testType: 'ACADEMIC' | 'GENERAL_TRAINING';
  level: string;
  xp: number;
  streakDays: number;
  longestStreak: number;
  lastActiveAt: string | null;
}

interface MeUser {
  name: string;
  email: string;
  emailVerified: boolean;
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
  profile: Profile | null;
}

const BANDS = Array.from({ length: 11 }, (_, i) => 4 + i * 0.5);
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

const fieldCls =
  'mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 outline-none transition focus:border-brand-400 focus:ring-4 focus:ring-brand-500/15 dark:border-white/10 dark:bg-white/5 dark:text-white';

export default function ProfilePage() {
  const t = useTranslations('profile');
  const [user, setUser] = useState<MeUser | null>(null);
  const [name, setName] = useState('');
  const [targetBand, setTargetBand] = useState(7);
  const [examDate, setExamDate] = useState('');
  const [testType, setTestType] = useState<Profile['testType']>('ACADEMIC');
  const [level, setLevel] = useState('B1');
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  useEffect(() => {
    apiFetch<{ user: MeUser }>('/auth/me')
      .then(({ user: me }) => {
        setUser(me);
        setName(me.name);
        setTargetBand(me.profile?.targetBand ?? 7);
        setExamDate(me.profile?.examDate ? me.profile.examDate.slice(0, 10) : '');
        setTestType(me.profile?.testType ?? 'ACADEMIC');
        setLevel(me.profile?.level ?? 'B1');
      })
      .catch(() => setStatus('error'));
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    setStatus('saving');
    try {
      const { user: updated } = await apiFetch<{ user: MeUser }>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          targetBand,
          examDate: examDate ? new Date(`${examDate}T00:00:00.000Z`).toISOString() : null,
          testType,
          level,
        }),
      });
      setUser(updated);
      setStatus('saved');
    } catch {
      setStatus('error');
    }
  }

  const xp = user?.profile?.xp ?? 0;
  const lvl = levelForXp(xp);
  const streak = effectiveStreak(
    {
      streakDays: user?.profile?.streakDays ?? 0,
      lastActiveAt: user?.profile?.lastActiveAt ? new Date(user.profile.lastActiveAt) : null,
    },
    new Date(),
  );

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{t('title')}</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('subtitle')}</p>
      </header>

      <Card className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <span className="grid h-20 w-20 shrink-0 place-items-center rounded-full bg-brand-600 text-3xl font-extrabold text-white">
          {(user?.name ?? '?').trim().charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xl font-extrabold">{user?.name ?? '…'}</p>
          <p className="truncate text-sm text-slate-500 dark:text-slate-400">{user?.email}</p>
          {user?.role === 'ADMIN' ? (
            <span className="mt-2 inline-block rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-bold text-brand-700 dark:bg-brand-500/15 dark:text-brand-200">
              {t('admin')}
            </span>
          ) : null}
        </div>
        <div className="grid grid-cols-3 gap-3 sm:w-auto">
          {[
            { icon: Sparkles, value: `${xp}`, label: 'XP' },
            { icon: Trophy, value: `${lvl.level}`, label: t('level') },
            { icon: Flame, value: `${streak}`, label: t('streak') },
          ].map(({ icon: Icon, value, label }) => (
            <div
              key={label}
              className="rounded-2xl bg-slate-50 px-4 py-3 text-center dark:bg-white/[0.04]"
            >
              <Icon className="mx-auto h-4 w-4 text-accent-500" />
              <p className="mt-1 text-lg font-extrabold">{value}</p>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {label}
              </p>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <form onSubmit={save} className="space-y-5">
          <h2 className="text-base font-bold">{t('details')}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-bold text-slate-700 dark:text-slate-200">
              {t('name')}
              <input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setStatus('idle');
                }}
                required
                maxLength={80}
                autoComplete="name"
                className={fieldCls}
              />
            </label>
            <label className="block text-sm font-bold text-slate-700 dark:text-slate-200">
              {t('email')}
              <input
                value={user?.email ?? ''}
                readOnly
                className={cn(fieldCls, 'cursor-not-allowed opacity-60')}
              />
            </label>
            <label className="block text-sm font-bold text-slate-700 dark:text-slate-200">
              {t('targetBand')}
              <select
                value={targetBand}
                onChange={(e) => {
                  setTargetBand(Number(e.target.value));
                  setStatus('idle');
                }}
                className={fieldCls}
              >
                {BANDS.map((band) => (
                  <option key={band} value={band}>
                    {band.toFixed(1)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-bold text-slate-700 dark:text-slate-200">
              {t('examDate')}
              <input
                type="date"
                value={examDate}
                onChange={(e) => {
                  setExamDate(e.target.value);
                  setStatus('idle');
                }}
                className={fieldCls}
              />
            </label>
            <label className="block text-sm font-bold text-slate-700 dark:text-slate-200">
              {t('testType')}
              <select
                value={testType}
                onChange={(e) => {
                  setTestType(e.target.value as Profile['testType']);
                  setStatus('idle');
                }}
                className={fieldCls}
              >
                <option value="ACADEMIC">Academic</option>
                <option value="GENERAL_TRAINING">General Training</option>
              </select>
            </label>
            <label className="block text-sm font-bold text-slate-700 dark:text-slate-200">
              {t('englishLevel')}
              <select
                value={LEVELS.includes(level) ? level : 'B1'}
                onChange={(e) => {
                  setLevel(e.target.value);
                  setStatus('idle');
                }}
                className={fieldCls}
              >
                {LEVELS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={status === 'saving' || !user}
              className={buttonClass('primary', 'md')}
            >
              {status === 'saving' ? t('saving') : t('save')}
            </button>
            {status === 'saved' ? (
              <span className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                <Check className="h-4 w-4" />
                {t('saved')}
              </span>
            ) : status === 'error' ? (
              <span className="text-sm font-semibold text-rose-600 dark:text-rose-400">
                {t('error')}
              </span>
            ) : null}
          </div>
        </form>
      </Card>
    </div>
  );
}
