'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Badge, BandPill, Button, Card } from '@goprep/ui';
import { AI_SCORE_DISCLAIMER, MAX_AUDIO_UPLOAD_BYTES, type SpeakingEvaluationResult } from '@goprep/shared';
import { apiFetch } from '@/lib/api-client';

interface SpeakingSection {
  id: string;
  orderIndex: number;
  title: string;
  metadata?: { part?: 'PART_1' | 'PART_2' | 'PART_3'; prepSeconds?: number; talkSeconds?: number } | null;
  questions: Array<{ id: string; orderIndex: number; prompt: string }>;
}

interface SpeakingSubmissionItem {
  id: string;
  partLabel?: string | null;
  status: 'QUEUED' | 'PROCESSING' | 'DONE' | 'FAILED';
  errorMessage?: string | null;
  evaluation?: {
    overallBand: number;
    model: string;
    criteria: SpeakingEvaluationResult['criteria'];
    feedback: {
      transcript: string;
      fillerWordsCount: number;
      fillerWordsDetected: string[];
      speakingRateWpm: number;
      transcriptIssues: SpeakingEvaluationResult['transcriptIssues'];
      summary: string;
      tips: string[];
    };
  } | null;
}

export default function SpeakingPage() {
  const t = useTranslations('speaking');
  const tCommon = useTranslations('common');

  const [sections, setSections] = useState<SpeakingSection[]>([]);
  const [sectionIdx, setSectionIdx] = useState(0);
  const [questionIdx, setQuestionIdx] = useState(0);
  const [groupId] = useState(() => `spk_${Date.now()}`);
  const [prepSeconds, setPrepSeconds] = useState(60);
  const [prepping, setPrepping] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [examinerAudioUrl, setExaminerAudioUrl] = useState<string | null>(null);
  const [groupItems, setGroupItems] = useState<SpeakingSubmissionItem[]>([]);
  const [combinedBand, setCombinedBand] = useState<number | null>(null);
  const [uploadingStatus, setUploadingStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStartedAtRef = useRef<number>(0);

  // Load Speaking test set from DB
  useEffect(() => {
    apiFetch<{ tests: Array<{ slug: string }> }>('/tests?skill=SPEAKING')
      .then(async (list) => {
        const firstSlug = list.tests[0]?.slug ?? 'sample-speaking-set-urban-life';
        const detail = await apiFetch<{ test: { sections: SpeakingSection[] } }>(`/tests/${firstSlug}`);
        setSections(detail.test.sections);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load speaking test'));
  }, []);

  const currentSection = sections[sectionIdx];
  const currentQuestion = currentSection?.questions[questionIdx];
  const currentPart =
    currentSection?.metadata?.part ??
    (sectionIdx === 0 ? 'PART_1' : sectionIdx === 1 ? 'PART_2' : 'PART_3');
  const maxTalkSec = currentPart === 'PART_2' ? 120 : 900;

  // Part 2 prep countdown
  useEffect(() => {
    if (!prepping) return;
    const id = setInterval(() => {
      setPrepSeconds((s) => {
        if (s <= 1) {
          setPrepping(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [prepping]);

  // Recording timer + auto-stop on Part 2 (2 min) or max 15 min
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => {
      setRecordSeconds((s) => {
        const next = s + 1;
        if (next >= maxTalkSec) {
          mediaRecorderRef.current?.stop();
          setRecording(false);
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [recording, maxTalkSec]);

  // Poll group status whenever any submission is pending
  useEffect(() => {
    const hasPending = groupItems.some((i) => i.status === 'QUEUED' || i.status === 'PROCESSING');
    if (!hasPending) return;
    const poll = setInterval(async () => {
      try {
        const res = await apiFetch<{
          combinedBand: number | null;
          items: SpeakingSubmissionItem[];
        }>(`/submissions/speaking-groups/${groupId}`);
        setGroupItems(res.items);
        setCombinedBand(res.combinedBand);
      } catch {
        // Ignore transient poll errors
      }
    }, 3000);
    return () => clearInterval(poll);
  }, [groupItems, groupId]);

  async function playExaminerQuestion() {
    if (!currentQuestion) return;
    setError(null);
    try {
      const res = await apiFetch<{ audioUrl: string }>('/tests/tts', {
        method: 'POST',
        body: JSON.stringify({ text: currentQuestion.prompt.slice(0, 600), voice: 'Kore' }),
      });
      setExaminerAudioUrl(res.audioUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'TTS audio error');
    }
  }

  async function startRecording() {
    if (!currentQuestion) return;
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/ogg';
      const recorder = new MediaRecorder(stream, { mimeType });
      const capturedPart = currentPart;
      const capturedPrompt = currentQuestion.prompt;
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const durationSeconds = Math.min(
          900,
          Math.max(1, Math.round((Date.now() - recordStartedAtRef.current) / 1000)),
        );
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size > MAX_AUDIO_UPLOAD_BYTES) {
          setError('Audio exceeds 25 MB limit');
          return;
        }
        await uploadAndSubmit(blob, mimeType, durationSeconds, capturedPart, capturedPrompt);
      };
      mediaRecorderRef.current = recorder;
      recordStartedAtRef.current = Date.now();
      setRecordSeconds(0);
      recorder.start();
      setRecording(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Microphone permission required');
    }
  }

  function stopRecording() {
    mediaRecorderRef.current?.stop();
    setRecording(false);
  }

  async function uploadAndSubmit(
    blob: Blob,
    mimeType: string,
    durationSeconds: number,
    part: 'PART_1' | 'PART_2' | 'PART_3',
    questionPrompt: string,
  ) {
    setUploadingStatus('UPLOADING');
    try {
      const presigned = await apiFetch<{ uploadUrl: string; objectKey: string }>(
        '/submissions/speaking/presign',
        {
          method: 'POST',
          body: JSON.stringify({
            mimeType,
            fileSizeBytes: Math.max(100, blob.size),
            durationSeconds,
          }),
        },
      );

      const uploadRes = await fetch(presigned.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType },
        body: blob,
      });
      if (!uploadRes.ok) throw new Error('Audio upload failed');

      const sub = await apiFetch<{ submissionId: string; status: string }>(
        '/submissions/speaking',
        {
          method: 'POST',
          body: JSON.stringify({
            part,
            partLabel: `${part}_Q${questionIdx + 1}`,
            groupId,
            questionPrompt,
            audioObjectKey: presigned.objectKey,
            audioMimeType: mimeType,
            durationSeconds,
            feedbackLanguage: 'uz',
          }),
        },
      );

      setGroupItems((prev) => [
        ...prev,
        { id: sub.submissionId, partLabel: `${part}_Q${questionIdx + 1}`, status: 'QUEUED' },
      ]);
      setUploadingStatus(null);
      advanceQuestion();
    } catch (err) {
      setUploadingStatus(null);
      setError(err instanceof Error ? err.message : 'Upload failed');
    }
  }

  function advanceQuestion() {
    if (!currentSection) return;
    setExaminerAudioUrl(null);
    if (questionIdx + 1 < currentSection.questions.length) {
      setQuestionIdx((i) => i + 1);
    } else if (sectionIdx + 1 < sections.length) {
      setSectionIdx((s) => s + 1);
      setQuestionIdx(0);
      setPrepSeconds(60);
      setPrepping(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('title')}</h1>
          <p className="text-xs text-slate-500">{AI_SCORE_DISCLAIMER}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {sections.map((sec, idx) => (
            <Button
              key={sec.id}
              size="sm"
              variant={sectionIdx === idx ? 'primary' : 'outline'}
              onClick={() => {
                setSectionIdx(idx);
                setQuestionIdx(0);
                setExaminerAudioUrl(null);
                setPrepSeconds(60);
                setPrepping(false);
              }}
            >
              {idx === 0 ? t('part1') : idx === 1 ? t('part2') : t('part3')}
            </Button>
          ))}
        </div>
      </div>

      {!currentQuestion ? (
        <p className="text-sm text-slate-500">{tCommon('loading')}</p>
      ) : (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <Badge tone="brand">
              {currentSection.title} · {questionIdx + 1}/{currentSection.questions.length}
            </Badge>
            {combinedBand !== null && (
              <BandPill band={combinedBand} label={t('combinedBand')} />
            )}
          </div>

          <p className="text-base font-medium leading-relaxed">{currentQuestion.prompt}</p>

          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" variant="outline" onClick={playExaminerQuestion}>
              {t('playExaminer')}
            </Button>
            {currentPart === 'PART_2' && (
              <Button size="sm" variant="outline" onClick={() => setPrepping((v) => !v)}>
                {t('prepTimer')} ({prepSeconds}s)
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={advanceQuestion}>
              {t('nextQuestion')} →
            </Button>
          </div>

          {examinerAudioUrl && (
            <audio controls autoPlay preload="none" src={examinerAudioUrl} className="w-full" />
          )}

          <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            {!recording ? (
              <Button onClick={startRecording} disabled={Boolean(uploadingStatus)}>
                {t('startRecord')}
              </Button>
            ) : (
              <Button variant="danger" onClick={stopRecording}>
                {t('stopSubmit')} ({recordSeconds}s / {maxTalkSec}s)
              </Button>
            )}
            {uploadingStatus && <Badge tone="neutral">{uploadingStatus}</Badge>}
          </div>

          {error && <p className="text-sm text-rose-600">{error}</p>}
        </Card>
      )}

      {groupItems.map((item) => (
        <Card key={item.id} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge tone="brand">{item.partLabel ?? 'SPEAKING'}</Badge>
              <Badge
                tone={
                  item.status === 'DONE'
                    ? 'emerald'
                    : item.status === 'FAILED'
                      ? 'rose'
                      : 'neutral'
                }
              >
                {item.status}
              </Badge>
            </div>
            {item.evaluation && <BandPill band={item.evaluation.overallBand} />}
          </div>

          {item.errorMessage && <p className="text-xs text-rose-600">{item.errorMessage}</p>}

          {item.evaluation && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge>
                  {t('fillerWords')}: {item.evaluation.feedback.fillerWordsCount}
                </Badge>
                <Badge>
                  {t('speakingSpeed')}: {Math.round(item.evaluation.feedback.speakingRateWpm)} WPM
                </Badge>
              </div>
              <p className="text-sm">{item.evaluation.feedback.summary}</p>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <h3 className="mb-1 text-xs font-bold uppercase text-slate-500">
                  {t('transcriptTitle')}
                </h3>
                <p className="text-sm leading-relaxed">{item.evaluation.feedback.transcript}</p>
              </div>
              {item.evaluation.feedback.transcriptIssues.map((iss, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-slate-200 p-2.5 text-xs dark:border-slate-800"
                >
                  <Badge tone="amber">{iss.issueType}</Badge>{' '}
                  <span className="font-semibold">&ldquo;{iss.excerpt}&rdquo;</span> →{' '}
                  <span className="text-emerald-600">{iss.suggestion}</span>
                  <p className="mt-1 text-slate-500">{iss.explanation}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}
