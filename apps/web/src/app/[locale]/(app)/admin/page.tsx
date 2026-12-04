'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Badge, Button, Card } from '@goprep/ui';
import { apiFetch } from '@/lib/api-client';

interface AdminOverview {
  metrics: {
    userCount: number;
    submissionCount: number;
    failedSubmissionsCount: number;
  };
  aiUsageByModel: Array<{
    feature: string;
    model: string;
    _count: number;
    _sum: {
      inputTokens: number | null;
      outputTokens: number | null;
      audioSeconds: number | null;
      estimatedCostUsd: number | null;
    };
  }>;
  aiCostByDay: Array<{ day: string; estimatedCostUsd: number }>;
  failedJobs: Array<{
    id: string;
    name: string;
    failedReason: string;
    attemptsMade: number;
  }>;
  plans: Array<{
    id: string;
    name: string;
    priceUzs: number;
    writingChecksPerWeek: number;
    speakingMocksPerWeek: number;
    tutorMessagesPerWeek: number;
  }>;
  tests: Array<{
    id: string;
    slug: string;
    title: string;
    skill: string;
    testType: string;
    isPublished: boolean;
  }>;
  auditLogs: Array<{
    id: string;
    action: string;
    entity: string;
    entityId: string | null;
    createdAt: string;
  }>;
}

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
}

export default function AdminPage() {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');

  const [data, setData] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newSkill, setNewSkill] = useState<'READING' | 'LISTENING' | 'WRITING' | 'SPEAKING'>('READING');
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const [overviewRes, usersRes] = await Promise.all([
        apiFetch<AdminOverview>('/admin/overview'),
        apiFetch<{ users: AdminUser[] }>('/admin/users'),
      ]);
      setData(overviewRes);
      setUsers(usersRes.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : tCommon('adminOnly'));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function retryJob(jobId: string) {
    await apiFetch(`/admin/jobs/${jobId}/retry`, { method: 'POST' });
    await load();
  }

  async function discardJob(jobId: string) {
    await apiFetch(`/admin/jobs/${jobId}`, { method: 'DELETE' });
    await load();
  }

  async function createTest(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !newSlug.trim()) return;
    await apiFetch('/admin/tests', {
      method: 'POST',
      body: JSON.stringify({
        slug: newSlug.trim(),
        title: newTitle.trim(),
        skill: newSkill,
        testType: 'ACADEMIC',
        durationSec: 1200,
      }),
    });
    setNewTitle('');
    setNewSlug('');
    await load();
  }

  async function togglePublish(id: string, current: boolean) {
    await apiFetch(`/admin/tests/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isPublished: !current }),
    });
    await load();
  }

  async function resetQuota(userId: string) {
    await apiFetch(`/admin/users/${userId}/reset-quota`, { method: 'POST' });
    await load();
  }

  async function changeRole(userId: string, role: AdminUser['role']) {
    await apiFetch(`/admin/users/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    await load();
  }

  if (error) {
    return <Card className="text-sm text-rose-600">{error}</Card>;
  }

  if (!data) {
    return <p className="text-sm text-slate-500">{tCommon('loading')}</p>;
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t('title')}</h1>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-xs text-slate-500">{t('users')}</p>
          <p className="text-2xl font-bold">{data.metrics.userCount}</p>
        </Card>
        <Card>
          <p className="text-xs text-slate-500">{t('submissions')}</p>
          <p className="text-2xl font-bold">{data.metrics.submissionCount}</p>
        </Card>
        <Card>
          <p className="text-xs text-slate-500">{t('failedJobs')}</p>
          <p className="text-2xl font-bold text-rose-600">{data.metrics.failedSubmissionsCount}</p>
        </Card>
      </div>

      {/* AI Cost Dashboard */}
      <Card className="space-y-3">
        <h2 className="text-base font-bold">{t('costDashboard')}</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800">
                <th className="py-2">Feature</th>
                <th>Model</th>
                <th>Calls</th>
                <th>Tokens (In/Out)</th>
                <th>Est. USD</th>
              </tr>
            </thead>
            <tbody>
              {data.aiUsageByModel.map((row, i) => (
                <tr key={i} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="py-2 font-medium">{row.feature}</td>
                  <td>{row.model}</td>
                  <td>{row._count}</td>
                  <td>
                    {row._sum.inputTokens ?? 0} / {row._sum.outputTokens ?? 0}
                  </td>
                  <td>${(row._sum.estimatedCostUsd ?? 0).toFixed(4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* DLQ Jobs */}
      <Card className="space-y-3">
        <h2 className="text-base font-bold">{t('dlqTitle')}</h2>
        {data.failedJobs.length === 0 ? (
          <p className="text-sm text-slate-500">—</p>
        ) : (
          <div className="space-y-2">
            {data.failedJobs.map((job) => (
              <div
                key={job.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
              >
                <div>
                  <Badge tone="rose">{job.name}</Badge>{' '}
                  <span className="font-mono">{job.id}</span> — {job.failedReason}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => retryJob(job.id)}>
                    {tCommon('retry')}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => discardJob(job.id)}>
                    {t('discard')}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Tests CRUD */}
      <Card className="space-y-4">
        <h2 className="text-base font-bold">{t('testsCrud')}</h2>
        <form onSubmit={createTest} className="grid gap-2 sm:grid-cols-4">
          <input
            type="text"
            placeholder="slug-name"
            value={newSlug}
            onChange={(e) => setNewSlug(e.target.value)}
            className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700"
          />
          <input
            type="text"
            placeholder="Test title"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700"
          />
          <select
            value={newSkill}
            onChange={(e) => setNewSkill(e.target.value as typeof newSkill)}
            className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700"
          >
            <option value="READING">READING</option>
            <option value="LISTENING">LISTENING</option>
            <option value="WRITING">WRITING</option>
            <option value="SPEAKING">SPEAKING</option>
          </select>
          <Button type="submit" size="sm">
            {t('createTest')}
          </Button>
        </form>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {data.tests.map((test) => (
            <div key={test.id} className="flex items-center justify-between py-2 text-xs">
              <div>
                <Badge tone="brand">{test.skill}</Badge>{' '}
                <span className="font-semibold">{test.title}</span>{' '}
                <span className="text-slate-400">({test.slug})</span>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => togglePublish(test.id, test.isPublished)}
              >
                {test.isPublished ? 'Published' : 'Draft'}
              </Button>
            </div>
          ))}
        </div>
      </Card>

      {/* Users Management */}
      <Card className="space-y-3">
        <h2 className="text-base font-bold">{t('users')}</h2>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {users.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
              <div>
                <span className="font-semibold">{u.name}</span> ({u.email})
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={u.role}
                  onChange={(e) => changeRole(u.id, e.target.value as AdminUser['role'])}
                  className="rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700"
                >
                  <option value="STUDENT">STUDENT</option>
                  <option value="TEACHER">TEACHER</option>
                  <option value="ADMIN">ADMIN</option>
                </select>
                <Button size="sm" variant="outline" onClick={() => resetQuota(u.id)}>
                  {t('resetQuota')}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Audit Log */}
      <Card className="space-y-2">
        <h2 className="text-base font-bold">{t('auditTitle')}</h2>
        <div className="space-y-1 text-xs text-slate-500">
          {data.auditLogs.map((log) => (
            <p key={log.id}>
              {log.createdAt.slice(0, 19)} · <span className="font-semibold">{log.action}</span> ·{' '}
              {log.entity} ({log.entityId ?? '—'})
            </p>
          ))}
        </div>
      </Card>
    </div>
  );
}
