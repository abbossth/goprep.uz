'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Badge, BandPill, Button, Card } from '@goprep/ui';
import { apiFetch } from '@/lib/api-client';

interface TestSummary {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  skill: 'READING' | 'LISTENING' | 'WRITING' | 'SPEAKING';
  testType: string;
  durationSec: number;
  isSample: boolean;
}

interface TestDetail extends TestSummary {
  sections: Array<{
    id: string;
    title: string;
    passageText: string | null;
    audioUrl: string | null;
    imageUrl: string | null;
    questions: Array<{
      id: string;
      orderIndex: number;
      type: string;
      prompt: string;
      options: string[] | null;
    }>;
  }>;
}

interface SubmitResponse {
  rawScore: number;
  totalPoints: number;
  bandScore: number;
  results: Array<{
    questionId: string;
    prompt: string;
    userAnswer: unknown;
    correctAnswer: unknown;
    isCorrect: boolean;
    explanation: string | null;
  }>;
}

export default function PracticePage() {
  const t = useTranslations('practice');
  const tCommon = useTranslations('common');
  const searchParams = useSearchParams();
  const slugParam = searchParams.get('slug');

  const [tests, setTests] = useState<TestSummary[]>([]);
  const [activeTest, setActiveTest] = useState<TestDetail | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<SubmitResponse | null>(null);
  const [examMode, setExamMode] = useState(false);
  const [playedSections, setPlayedSections] = useState<Record<string, number>>({});
  const [ttsUrls, setTtsUrls] = useState<Record<string, string>>({});
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({});

  useEffect(() => {
    apiFetch<{ tests: TestSummary[] }>('/tests')
      .then((res) =>
        setTests(res.tests.filter((item) => item.skill === 'READING' || item.skill === 'LISTENING')),
      )
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load tests'));
  }, []);

  useEffect(() => {
    if (slugParam) {
      void openTest(slugParam);
    }
  }, [slugParam]);

  useEffect(() => {
    if (secondsLeft === null || secondsLeft <= 0) return;
    const id = setInterval(() => {
      setSecondsLeft((s) => (s && s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [secondsLeft]);

  async function openTest(slug: string) {
    setError(null);
    setResult(null);
    setAnswers({});
    setPlayedSections({});
    const res = await apiFetch<{ test: TestDetail }>(`/tests/${slug}`);
    setActiveTest(res.test);
    setSecondsLeft(res.test.durationSec);
  }

  async function generateSectionTts(sectionId: string, script: string) {
    setError(null);
    try {
      const clean = script.replace(/^Transcript\s*\([^)]*\):\s*/i, '').slice(0, 600);
      const res = await apiFetch<{ audioUrl: string }>('/tests/tts', {
        method: 'POST',
        body: JSON.stringify({ text: clean, voice: 'Kore' }),
      });
      setTtsUrls((prev) => ({ ...prev, [sectionId]: res.audioUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Audio generation failed');
    }
  }

  function handleAudioPlay(sectionId: string) {
    const count = playedSections[sectionId] ?? 0;
    if (examMode && count >= 1) {
      audioRefs.current[sectionId]?.pause();
      setError(t('playLimitReached'));
      return;
    }
    setPlayedSections((prev) => ({ ...prev, [sectionId]: count + 1 }));
  }

  async function submitTest() {
    if (!activeTest) return;
    setError(null);
    try {
      const res = await apiFetch<SubmitResponse>(`/tests/${activeTest.slug}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers }),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : tCommon('signInRequired'));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('title')}</h1>
          <p className="text-sm text-slate-500">{t('subtitle')}</p>
        </div>

        <Button
          size="sm"
          variant={examMode ? 'primary' : 'outline'}
          onClick={() => setExamMode((v) => !v)}
        >
          {examMode ? t('examMode') : t('practiceMode')}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {tests.map((test) => (
          <Card key={test.id} className="flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge tone="brand">{test.skill}</Badge>
                <Badge>{test.testType}</Badge>
                {test.isSample && <Badge>{tCommon('sample')}</Badge>}
              </div>
              <h2 className="text-base font-bold">{test.title}</h2>
              <p className="text-xs text-slate-500">{test.description}</p>
            </div>
            <Button size="sm" onClick={() => openTest(test.slug)}>
              {t('openTest')}
            </Button>
          </Card>
        ))}
      </div>

      {activeTest && (
        <Card className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold">{activeTest.title}</h2>
            {secondsLeft !== null && (
              <Badge tone="brand" className="font-mono tabular-nums">
                {String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:
                {String(secondsLeft % 60).padStart(2, '0')}
              </Badge>
            )}
          </div>

          {activeTest.sections.map((section) => {
            const audioSrc = section.audioUrl || ttsUrls[section.id] || null;
            const locked = examMode && (playedSections[section.id] ?? 0) >= 1;
            return (
              <div key={section.id} className="space-y-4">
                <h3 className="text-base font-semibold">{section.title}</h3>

                {activeTest.skill === 'LISTENING' && (
                  <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    {audioSrc ? (
                      <audio
                        ref={(el) => {
                          audioRefs.current[section.id] = el;
                        }}
                        controls={!locked}
                        preload="none"
                        src={audioSrc}
                        onPlay={() => handleAudioPlay(section.id)}
                        className="w-full"
                      />
                    ) : (
                      section.passageText && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => generateSectionTts(section.id, section.passageText!)}
                        >
                          Play Sample Audio (TTS)
                        </Button>
                      )
                    )}
                    {locked && <p className="text-xs text-amber-600">{t('playLimitReached')}</p>}
                  </div>
                )}

                {section.imageUrl && (
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800">
                    <img
                      src={section.imageUrl}
                      alt={section.title}
                      className="mx-auto max-h-72 w-auto"
                    />
                  </div>
                )}

                {section.passageText && !(activeTest.skill === 'LISTENING' && examMode) && (
                  <p className="whitespace-pre-line rounded-xl bg-slate-50 p-4 text-sm leading-relaxed dark:bg-slate-800/60">
                    {section.passageText}
                  </p>
                )}

                <div className="space-y-4">
                  {section.questions.map((q) => (
                    <div
                      key={q.id}
                      className="space-y-2 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium">
                          {q.orderIndex}. {q.prompt}
                        </p>
                        <Badge>{q.type}</Badge>
                      </div>
                      {Array.isArray(q.options) && q.options.length > 0 ? (
                        <div className="grid gap-2 sm:grid-cols-2">
                          {q.options.map((opt) => (
                            <label
                              key={opt}
                              className="flex cursor-pointer items-center gap-2 text-sm"
                            >
                              <input
                                type="radio"
                                name={q.id}
                                value={opt}
                                checked={answers[q.id] === opt}
                                onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={answers[q.id] ?? ''}
                          onChange={(e) =>
                            setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          placeholder={t('answerPlaceholder')}
                          className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {error && <p className="text-sm text-rose-600">{error}</p>}

          <Button onClick={submitTest}>{t('submitAnswers')}</Button>
        </Card>
      )}

      {result && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <BandPill band={result.bandScore} label="Band" />
            <span className="text-sm font-semibold">
              {t('score')}: {result.rawScore} / {result.totalPoints}
            </span>
          </div>
          <div className="space-y-2">
            {result.results.map((r) => (
              <div
                key={r.questionId}
                className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
              >
                <p className="font-semibold">{r.prompt}</p>
                <p className={r.isCorrect ? 'text-emerald-600' : 'text-rose-600'}>
                  {t('yourAnswer')}: {String(r.userAnswer || '—')} | {t('correctAnswer')}:{' '}
                  {String(r.correctAnswer)}
                </p>
                {r.explanation && <p className="mt-1 text-slate-500">{r.explanation}</p>}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
