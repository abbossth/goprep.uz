'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Badge, BandPill, Button, Card } from '@goprep/ui';
import { AI_SCORE_DISCLAIMER, type WritingEvaluationResult } from '@goprep/shared';
import { apiFetch } from '@/lib/api-client';

interface WritingTestDetail {
  slug: string;
  title: string;
  testType: 'ACADEMIC' | 'GENERAL_TRAINING';
  durationSec: number;
  sections: Array<{
    imageUrl: string | null;
    passageText: string | null;
    questions: Array<{ prompt: string }>;
  }>;
}

interface SubmissionItem {
  id: string;
  type: 'WRITING_T1' | 'WRITING_T2' | 'SPEAKING';
  testType?: 'ACADEMIC' | 'GENERAL_TRAINING' | null;
  status: 'QUEUED' | 'PROCESSING' | 'DONE' | 'FAILED';
  promptText: string;
  contentText?: string | null;
  errorMessage?: string | null;
  createdAt: string;
  evaluation?: {
    overallBand: number;
    model: string;
    promptVersion: string;
    criteria: WritingEvaluationResult['criteria'];
    feedback: {
      summary: string;
      summaryUz: string;
      inlineCorrections: WritingEvaluationResult['inlineCorrections'];
      improvedEssay: string;
      bandBoostTips: WritingEvaluationResult['bandBoostTips'];
    };
  } | null;
}

export default function WritingPage() {
  const t = useTranslations('writing');
  const tCommon = useTranslations('common');
  const searchParams = useSearchParams();
  const initialId = searchParams.get('submissionId');

  const [mode, setMode] = useState<'T1_AC' | 'T1_GT' | 'T2'>('T2');
  const [promptText, setPromptText] = useState('');
  const [chartImageUrl, setChartImageUrl] = useState<string | null>(null);
  const [dataSummary, setDataSummary] = useState<string | null>(null);
  const [essayText, setEssayText] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(2400);
  const [timerRunning, setTimerRunning] = useState(false);
  const [explainLang, setExplainLang] = useState<'uz' | 'en'>('uz');
  const [submissionId, setSubmissionId] = useState<string | null>(initialId);
  const [status, setStatus] = useState<string | null>(null);
  const [evaluation, setEvaluation] = useState<SubmissionItem['evaluation']>(null);
  const [history, setHistory] = useState<SubmissionItem[]>([]);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const taskType = mode === 'T2' ? 'WRITING_T2' : 'WRITING_T1';
  const testType = mode === 'T1_GT' ? 'GENERAL_TRAINING' : 'ACADEMIC';

  const wordCount = useMemo(
    () => essayText.trim().split(/\s+/).filter(Boolean).length,
    [essayText],
  );

  // Load sample prompt + chart from DB for the selected mode
  useEffect(() => {
    const slug =
      mode === 'T1_AC'
        ? 'sample-writing-task-1-solar-uzbekistan'
        : mode === 'T1_GT'
          ? 'sample-writing-task-1-gt-letter'
          : 'sample-writing-task-2-remote-university';

    apiFetch<{ test: WritingTestDetail }>(`/tests/${slug}`)
      .then((res) => {
        const sec = res.test.sections[0];
        setChartImageUrl(sec?.imageUrl ?? null);
        setDataSummary(sec?.passageText ?? null);
        setPromptText(sec?.questions[0]?.prompt ?? '');
      })
      .catch(() => undefined);
  }, [mode]);

  // Load past Writing submissions
  useEffect(() => {
    apiFetch<{ items: SubmissionItem[] }>('/submissions')
      .then((res) => {
        setHistory(res.items.filter((s) => s.type === 'WRITING_T1' || s.type === 'WRITING_T2'));
      })
      .catch(() => undefined);
  }, [status]);

  // Open submission if passed in URL or clicked from history
  useEffect(() => {
    if (!initialId) return;
    apiFetch<{ submission: SubmissionItem }>(`/submissions/${initialId}`)
      .then((res) => {
        setPromptText(res.submission.promptText);
        setEssayText(res.submission.contentText ?? '');
        setStatus(res.submission.status);
        setEvaluation(res.submission.evaluation ?? null);
      })
      .catch(() => undefined);
  }, [initialId]);

  useEffect(() => {
    if (initialId) return;
    const saved = window.localStorage.getItem(`goprep_draft_${mode}`);
    if (saved !== null) setEssayText(saved);
  }, [mode, initialId]);

  useEffect(() => {
    window.localStorage.setItem(`goprep_draft_${mode}`, essayText);
  }, [essayText, mode]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  // Poll submission status every 3s
  useEffect(() => {
    if (!submissionId) return;
    const pollId = setInterval(async () => {
      try {
        const res = await apiFetch<{ submission: SubmissionItem }>(`/submissions/${submissionId}`);
        setStatus(res.submission.status);
        if (res.submission.status === 'DONE') {
          setEvaluation(res.submission.evaluation ?? null);
          clearInterval(pollId);
        } else if (res.submission.status === 'FAILED') {
          setError(res.submission.errorMessage || 'AI evaluation failed');
          clearInterval(pollId);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 3000);
    return () => clearInterval(pollId);
  }, [submissionId]);

  function switchMode(next: 'T1_AC' | 'T1_GT' | 'T2') {
    setMode(next);
    setSecondsLeft(next === 'T2' ? 2400 : 1200);
    setTimerRunning(false);
    setEvaluation(null);
    setSubmissionId(null);
    setStatus(null);
  }

  async function handleSubmit() {
    setError(null);
    setEvaluation(null);
    setStatus('QUEUED');
    try {
      const totalDuration = (mode === 'T2' ? 2400 : 1200) - secondsLeft;
      const res = await apiFetch<{ submissionId: string; status: string }>('/submissions/writing', {
        method: 'POST',
        body: JSON.stringify({
          taskType,
          testType,
          promptText,
          essayText,
          durationSeconds: Math.max(0, totalDuration),
          feedbackLanguage: explainLang,
        }),
      });
      setSubmissionId(res.submissionId);
      setStatus(res.status);
    } catch (err) {
      setStatus(null);
      setError(err instanceof Error ? err.message : 'Submission error');
    }
  }

  function copyFeedback() {
    if (!evaluation) return;
    const summary = explainLang === 'uz' ? evaluation.feedback.summaryUz : evaluation.feedback.summary;
    const text = `GoPrep.uz Writing Estimate: Band ${evaluation.overallBand}\n\n${summary}\n\nImproved Essay:\n${evaluation.feedback.improvedEssay}`;
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold">{t('title')}</h1>
          <p className="text-xs text-slate-500">{AI_SCORE_DISCLAIMER}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={mode === 'T1_AC' ? 'primary' : 'outline'}
            onClick={() => switchMode('T1_AC')}
          >
            {t('task1Academic')}
          </Button>
          <Button
            size="sm"
            variant={mode === 'T1_GT' ? 'primary' : 'outline'}
            onClick={() => switchMode('T1_GT')}
          >
            {t('task1Gt')}
          </Button>
          <Button
            size="sm"
            variant={mode === 'T2' ? 'primary' : 'outline'}
            onClick={() => switchMode('T2')}
          >
            {t('task2')}
          </Button>
        </div>
      </div>

      <Card className="space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Badge tone="brand">
            {t('words')}: {wordCount} / {taskType === 'WRITING_T1' ? '150+' : '250+'}
          </Badge>
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-bold tabular-nums">
              {mm}:{ss}
            </span>
            <Button size="sm" variant="outline" onClick={() => setTimerRunning((v) => !v)}>
              {timerRunning ? 'Pause' : 'Start Timer'}
            </Button>
          </div>
        </div>

        {chartImageUrl && (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800">
            <img src={chartImageUrl} alt="Task 1 Academic Chart" className="mx-auto max-h-72 w-auto" />
            {dataSummary && <p className="mt-2 text-xs text-slate-600">{dataSummary}</p>}
          </div>
        )}

        <div className="space-y-1">
          <label htmlFor="prompt" className="text-xs font-semibold uppercase text-slate-500">
            {t('promptLabel')}
          </label>
          <textarea
            id="prompt"
            rows={3}
            value={promptText}
            onChange={(e) => setPromptText(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-transparent p-3 text-sm dark:border-slate-700"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="essay" className="text-xs font-semibold uppercase text-slate-500">
            {t('essayLabel')}
          </label>
          <textarea
            id="essay"
            rows={12}
            value={essayText}
            onChange={(e) => setEssayText(e.target.value)}
            placeholder={t('essayPlaceholder')}
            className="w-full rounded-xl border border-slate-300 bg-transparent p-3.5 text-sm leading-relaxed dark:border-slate-700"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <span>{t('explainLang')}</span>
            <Button
              size="sm"
              variant={explainLang === 'uz' ? 'primary' : 'outline'}
              onClick={() => setExplainLang('uz')}
            >
              UZ
            </Button>
            <Button
              size="sm"
              variant={explainLang === 'en' ? 'primary' : 'outline'}
              onClick={() => setExplainLang('en')}
            >
              EN
            </Button>
          </div>

          <Button
            onClick={handleSubmit}
            disabled={
              promptText.trim().length < 10 ||
              wordCount < 5 ||
              status === 'QUEUED' ||
              status === 'PROCESSING'
            }
          >
            {status === 'QUEUED' || status === 'PROCESSING'
              ? t('submitting', { status })
              : t('submit')}
          </Button>
        </div>

        {error && <p className="text-sm text-rose-600">{error}</p>}
      </Card>

      {evaluation && (
        <div className="space-y-4">
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <BandPill band={evaluation.overallBand} label="Writing Estimate" />
              <div className="flex items-center gap-2 print:hidden">
                <Button size="sm" variant="outline" onClick={copyFeedback}>
                  {copied ? tCommon('copied') : tCommon('copy')}
                </Button>
                <Button size="sm" variant="outline" onClick={() => window.print()}>
                  {tCommon('printPdf')}
                </Button>
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Model: {evaluation.model} · Prompt {evaluation.promptVersion}
            </p>
            <p className="text-sm leading-relaxed">
              {explainLang === 'uz' ? evaluation.feedback.summaryUz : evaluation.feedback.summary}
            </p>
            <p className="text-xs text-slate-500">{AI_SCORE_DISCLAIMER}</p>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            {Object.entries(evaluation.criteria).map(([key, crit]) => (
              <Card key={key} className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold capitalize">{key}</h3>
                  <BandPill band={crit.band} />
                </div>
                <p className="text-xs font-semibold text-emerald-600">{t('strengths')}</p>
                <ul className="list-disc pl-4 text-xs text-slate-600 dark:text-slate-300">
                  {crit.strengths.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
                <p className="text-xs font-semibold text-amber-600">{t('weaknesses')}</p>
                <ul className="list-disc pl-4 text-xs text-slate-600 dark:text-slate-300">
                  {crit.weaknesses.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                  {crit.evidenceQuotes.map((q, i) => (
                    <li key={`q_${i}`} className="italic">
                      &ldquo;{q}&rdquo;
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>

          <Card className="space-y-3">
            <h3 className="text-base font-bold">{t('inlineCorrections')}</h3>
            <div className="space-y-2">
              {evaluation.feedback.inlineCorrections.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                >
                  <p className="line-through text-rose-600">{item.original}</p>
                  <p className="font-semibold text-emerald-600">{item.suggestion}</p>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">
                    {explainLang === 'uz' ? item.explanationUz : item.explanation}
                  </p>
                </div>
              ))}
            </div>
          </Card>

          <Card className="space-y-3">
            <h3 className="text-base font-bold">{t('boostPlan')}</h3>
            <ul className="space-y-2 text-sm">
              {evaluation.feedback.bandBoostTips.map((tip, i) => (
                <li key={i} className="flex items-start gap-2">
                  <Badge tone="brand">{tip.targetDelta}</Badge>
                  <span>{explainLang === 'uz' ? tip.actionUz : tip.action}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="space-y-3">
            <h3 className="text-base font-bold">{t('sideBySide')}</h3>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <p className="mb-2 text-xs font-bold uppercase text-slate-500">{t('yourEssay')}</p>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {essayText}
                </p>
              </div>
              <div className="rounded-xl border border-brand-200 bg-brand-50/30 p-3 dark:border-brand-900 dark:bg-brand-950/20">
                <p className="mb-2 text-xs font-bold uppercase text-brand-700 dark:text-brand-300">
                  {t('improvedEssay')}
                </p>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                  {evaluation.feedback.improvedEssay}
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}

      {history.length > 0 && (
        <Card className="space-y-3 print:hidden">
          <h2 className="text-base font-bold">{t('history')}</h2>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {history.slice(0, 8).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setPromptText(item.promptText);
                  setEssayText(item.contentText ?? '');
                  setStatus(item.status);
                  setEvaluation(item.evaluation ?? null);
                  setSubmissionId(item.id);
                }}
                className="flex w-full items-center justify-between py-2.5 text-left text-sm hover:opacity-80 cursor-pointer"
              >
                <span className="truncate pr-3">
                  {item.type} · {item.promptText.slice(0, 65)}...
                </span>
                <span className="shrink-0 font-bold">
                  {item.evaluation ? `Band ${item.evaluation.overallBand.toFixed(1)}` : item.status}
                </span>
              </button>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
