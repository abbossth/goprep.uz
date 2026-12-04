'use client';

import { useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import { Badge, BandPill, Button, Card } from '@goprep/ui';
import { AI_SCORE_DISCLAIMER, type WritingEvaluationResult } from '@goprep/shared';
import { apiFetch, getAuthToken, WS_BASE_URL } from '@/lib/api-client';

const SAMPLE_PROMPTS = {
  WRITING_T1:
    'The table summarizes the percentage of electricity generated from solar and wind sources across three pilot regions between 2015 and 2025. Summarize the information by selecting and reporting the main features, and make comparisons where relevant. Write at least 150 words.',
  WRITING_T2:
    'Many universities now offer full degree programs online so students in smaller cities can study without relocating. Do the advantages of online higher education outweigh the disadvantages? Give reasons for your answer and include relevant examples.',
};

interface SubmissionPayload {
  submission: {
    id: string;
    status: 'QUEUED' | 'PROCESSING' | 'DONE' | 'FAILED';
    errorMessage?: string | null;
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
  };
}

export default function WritingPage() {
  const [taskType, setTaskType] = useState<'WRITING_T1' | 'WRITING_T2'>('WRITING_T2');
  const [promptText, setPromptText] = useState(SAMPLE_PROMPTS.WRITING_T2);
  const [essayText, setEssayText] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(2400);
  const [timerRunning, setTimerRunning] = useState(false);
  const [explainLang, setExplainLang] = useState<'uz' | 'en'>('uz');
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [evaluation, setEvaluation] = useState<SubmissionPayload['submission']['evaluation']>(null);
  const [error, setError] = useState<string | null>(null);

  const wordCount = useMemo(
    () => essayText.trim().split(/\s+/).filter(Boolean).length,
    [essayText],
  );

  // Restore autosave draft
  useEffect(() => {
    const saved = window.localStorage.getItem(`goprep_draft_${taskType}`);
    if (saved) setEssayText(saved);
  }, [taskType]);

  // Autosave every change
  useEffect(() => {
    window.localStorage.setItem(`goprep_draft_${taskType}`, essayText);
  }, [essayText, taskType]);

  // Countdown timer
  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  // WebSocket + polling fallback for async BullMQ job completion
  useEffect(() => {
    if (!submissionId) return;
    const token = getAuthToken();
    // WS_BASE_URL='disabled' on hosts without WebSockets (Vercel); polling below still works.
    const socket =
      token && WS_BASE_URL !== 'disabled'
        ? io(`${WS_BASE_URL}/ws`, { auth: { token }, transports: ['websocket'] })
        : null;

    socket?.on('submission:update', (evt: { submissionId: string; status: string }) => {
      if (evt.submissionId === submissionId) {
        setStatus(evt.status);
        if (evt.status === 'DONE' || evt.status === 'FAILED') {
          apiFetch<SubmissionPayload>(`/submissions/${submissionId}`).then((res) => {
            setEvaluation(res.submission.evaluation ?? null);
            if (res.submission.errorMessage) setError(res.submission.errorMessage);
          });
        }
      }
    });

    const pollId = setInterval(async () => {
      try {
        const res = await apiFetch<SubmissionPayload>(`/submissions/${submissionId}`);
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

    return () => {
      socket?.disconnect();
      clearInterval(pollId);
    };
  }, [submissionId]);

  function switchTask(next: 'WRITING_T1' | 'WRITING_T2') {
    setTaskType(next);
    setPromptText(SAMPLE_PROMPTS[next]);
    setSecondsLeft(next === 'WRITING_T1' ? 1200 : 2400);
    setTimerRunning(false);
  }

  async function handleSubmit() {
    setError(null);
    setEvaluation(null);
    setStatus('QUEUED');
    try {
      const totalDuration = (taskType === 'WRITING_T1' ? 1200 : 2400) - secondsLeft;
      const res = await apiFetch<{ submissionId: string; status: string }>('/submissions/writing', {
        method: 'POST',
        body: JSON.stringify({
          taskType,
          testType: 'ACADEMIC',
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
      setError(err instanceof Error ? err.message : 'Topshirishda xatolik');
    }
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Writing Checker (Task 1 &amp; 2)</h1>
          <p className="text-xs text-slate-500">{AI_SCORE_DISCLAIMER}</p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={taskType === 'WRITING_T1' ? 'primary' : 'outline'}
            onClick={() => switchTask('WRITING_T1')}
          >
            Task 1 (20 min)
          </Button>
          <Button
            size="sm"
            variant={taskType === 'WRITING_T2' ? 'primary' : 'outline'}
            onClick={() => switchTask('WRITING_T2')}
          >
            Task 2 (40 min)
          </Button>
        </div>
      </div>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Badge tone="teal">
            So‘zlar: {wordCount} / {taskType === 'WRITING_T1' ? '150+' : '250+'}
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

        <div className="space-y-1">
          <label htmlFor="prompt" className="text-xs font-semibold uppercase text-slate-500">
            Savol (Prompt)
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
            Insho matni (avtomatik saqlanadi)
          </label>
          <textarea
            id="essay"
            rows={12}
            value={essayText}
            onChange={(e) => setEssayText(e.target.value)}
            placeholder="Write your IELTS essay here..."
            className="w-full rounded-xl border border-slate-300 bg-transparent p-3.5 text-sm leading-relaxed dark:border-slate-700"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <span>Izoh tili:</span>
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

          <Button onClick={handleSubmit} disabled={wordCount < 5 || status === 'QUEUED' || status === 'PROCESSING'}>
            {status === 'QUEUED' || status === 'PROCESSING'
              ? `Tekshirilmoqda (${status})...`
              : 'AI tekshiruvga yuborish'}
          </Button>
        </div>

        {error && <p className="text-sm text-rose-600">{error}</p>}
      </Card>

      {evaluation && (
        <div className="space-y-4">
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <BandPill band={evaluation.overallBand} label="Writing Estimate" />
              <span className="text-xs text-slate-500">
                Model: {evaluation.model} · Prompt {evaluation.promptVersion}
              </span>
            </div>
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
                <p className="text-xs font-semibold text-emerald-600">Strengths</p>
                <ul className="list-disc pl-4 text-xs text-slate-600 dark:text-slate-300">
                  {crit.strengths.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
                <p className="text-xs font-semibold text-amber-600">Weaknesses &amp; Quotes</p>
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
            <h3 className="text-base font-bold">Inline Corrections</h3>
            <div className="space-y-2">
              {evaluation.feedback.inlineCorrections.map((item, idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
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
            <h3 className="text-base font-bold">+0.5 / +1.0 Band Boost Plan</h3>
            <ul className="space-y-2 text-sm">
              {evaluation.feedback.bandBoostTips.map((tip, i) => (
                <li key={i} className="flex items-start gap-2">
                  <Badge tone="teal">{tip.targetDelta}</Badge>
                  <span>{explainLang === 'uz' ? tip.actionUz : tip.action}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="space-y-2">
            <h3 className="text-base font-bold">Improved Model Version</h3>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {evaluation.feedback.improvedEssay}
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}
