'use client';

import { useEffect, useState } from 'react';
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
  const [tests, setTests] = useState<TestSummary[]>([]);
  const [activeTest, setActiveTest] = useState<TestDetail | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<SubmitResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ tests: TestSummary[] }>('/tests')
      .then((res) =>
        setTests(res.tests.filter((t) => t.skill === 'READING' || t.skill === 'LISTENING')),
      )
      .catch((err) => setError(err instanceof Error ? err.message : 'Testlarni yuklashda xato'));
  }, []);

  async function openTest(slug: string) {
    setError(null);
    setResult(null);
    setAnswers({});
    const res = await apiFetch<{ test: TestDetail }>(`/tests/${slug}`);
    setActiveTest(res.test);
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
      setError(err instanceof Error ? err.message : 'Tekshirishda xato (avval tizimga kiring)');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Reading &amp; Listening Practice</h1>
        <p className="text-sm text-slate-500">
          3G uchun optimallashtirilgan: audio faqat kerak bo‘lganda yuklanadi.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {tests.map((test) => (
          <Card key={test.id} className="flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge tone="teal">{test.skill}</Badge>
                {test.isSample && <Badge>Sample</Badge>}
              </div>
              <h2 className="text-base font-bold">{test.title}</h2>
              <p className="text-xs text-slate-500">{test.description}</p>
            </div>
            <Button size="sm" onClick={() => openTest(test.slug)}>
              Testni ochish
            </Button>
          </Card>
        ))}
      </div>

      {activeTest && (
        <Card className="space-y-6">
          <h2 className="text-xl font-bold">{activeTest.title}</h2>

          {activeTest.sections.map((section) => (
            <div key={section.id} className="space-y-4">
              <h3 className="text-base font-semibold">{section.title}</h3>
              {section.audioUrl && (
                <audio controls preload="none" src={section.audioUrl} className="w-full" />
              )}
              {section.passageText && (
                <p className="rounded-xl bg-slate-50 p-4 text-sm leading-relaxed dark:bg-slate-800/60">
                  {section.passageText}
                </p>
              )}

              <div className="space-y-4">
                {section.questions.map((q) => (
                  <div key={q.id} className="space-y-2 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                    <p className="text-sm font-medium">
                      {q.orderIndex}. {q.prompt}
                    </p>
                    {Array.isArray(q.options) ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {q.options.map((opt) => (
                          <label key={opt} className="flex cursor-pointer items-center gap-2 text-sm">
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
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Javobingizni kiriting..."
                        className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}

          {error && <p className="text-sm text-rose-600">{error}</p>}

          <Button onClick={submitTest}>Javoblarni tekshirish</Button>
        </Card>
      )}

      {result && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <BandPill band={result.bandScore} label="Natija" />
            <span className="text-sm font-semibold">
              To‘g‘ri: {result.rawScore} / {result.totalPoints}
            </span>
          </div>
          <div className="space-y-2">
            {result.results.map((r) => (
              <div key={r.questionId} className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
                <p className="font-semibold">{r.prompt}</p>
                <p className={r.isCorrect ? 'text-emerald-600' : 'text-rose-600'}>
                  Sizning javob: {String(r.userAnswer || '—')} | To‘g‘ri javob: {String(r.correctAnswer)}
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
