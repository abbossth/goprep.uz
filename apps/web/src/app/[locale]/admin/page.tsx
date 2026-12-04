'use client';

import { useEffect, useState } from 'react';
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
  }>;
}

export default function AdminPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const res = await apiFetch<AdminOverview>('/admin/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin huquqi talab qilinadi');
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function retryJob(jobId: string) {
    await apiFetch(`/admin/jobs/${jobId}/retry`, { method: 'POST' });
    await load();
  }

  if (error) {
    return <Card className="text-sm text-rose-600">{error}</Card>;
  }

  if (!data) {
    return <p className="text-sm text-slate-500">Admin panel yuklanmoqda...</p>;
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin Panel</h1>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-xs text-slate-500">Foydalanuvchilar</p>
          <p className="text-2xl font-bold">{data.metrics.userCount}</p>
        </Card>
        <Card>
          <p className="text-xs text-slate-500">Jami tekshiruvlar</p>
          <p className="text-2xl font-bold">{data.metrics.submissionCount}</p>
        </Card>
        <Card>
          <p className="text-xs text-slate-500">Xatolik bilan tugagan AI joblar</p>
          <p className="text-2xl font-bold text-rose-600">{data.metrics.failedSubmissionsCount}</p>
        </Card>
      </div>

      <Card className="space-y-3">
        <h2 className="text-base font-bold">AI Cost Dashboard</h2>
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

      <Card className="space-y-3">
        <h2 className="text-base font-bold">Failed AI Jobs (DLQ)</h2>
        {data.failedJobs.length === 0 ? (
          <p className="text-sm text-slate-500">Xatoli joblar yo‘q.</p>
        ) : (
          <div className="space-y-2">
            {data.failedJobs.map((job) => (
              <div key={job.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
                <div>
                  <Badge tone="rose">{job.name}</Badge>{' '}
                  <span className="font-mono">{job.id}</span> — {job.failedReason}
                </div>
                <Button size="sm" variant="outline" onClick={() => retryJob(job.id)}>
                  Qayta urinish
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
