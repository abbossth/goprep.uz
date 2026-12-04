'use client';

import { useEffect, useRef, useState } from 'react';
import { Badge, BandPill, Button, Card } from '@goprep/ui';
import { AI_SCORE_DISCLAIMER, type SpeakingEvaluationResult } from '@goprep/shared';
import { apiFetch } from '@/lib/api-client';

const SPEAKING_PARTS = {
  PART_1: 'Do you prefer studying in the morning or late at night? Why?',
  PART_2:
    'Describe a practical skill you learned outside school or university. You should say: what the skill is, how you learned it, why it was useful, and explain how you would teach it to a friend.',
  PART_3:
    'Why do some practical skills remain valuable even as technology automates routine tasks?',
};

interface SpeakingSubmissionResponse {
  submission: {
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
  };
}

export default function SpeakingPage() {
  const [part, setPart] = useState<'PART_1' | 'PART_2' | 'PART_3'>('PART_2');
  const [prepSeconds, setPrepSeconds] = useState(60);
  const [prepping, setPrepping] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [examinerAudioUrl, setExaminerAudioUrl] = useState<string | null>(null);
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [result, setResult] =
    useState<SpeakingSubmissionResponse['submission']['evaluation']>(null);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  // Wall-clock start of the recording. The `recordSeconds` state cannot be used inside
  // `recorder.onstop`: that closure is created when recording starts and would see a stale 0.
  const recordStartedAtRef = useRef<number>(0);

  useEffect(() => {
    if (!prepping) return;
    const id = setInterval(() => {
      setPrepSeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [prepping]);

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [recording]);

  useEffect(() => {
    if (!submissionId) return;
    const poll = setInterval(async () => {
      try {
        const res = await apiFetch<SpeakingSubmissionResponse>(`/submissions/${submissionId}`);
        setStatus(res.submission.status);
        if (res.submission.status === 'DONE') {
          setResult(res.submission.evaluation ?? null);
          clearInterval(poll);
        } else if (res.submission.status === 'FAILED') {
          setError(res.submission.errorMessage || 'Speaking evaluation failed');
          clearInterval(poll);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 3000);
    return () => clearInterval(poll);
  }, [submissionId]);

  async function playExaminerQuestion() {
    setError(null);
    try {
      const res = await apiFetch<{ audioUrl: string }>('/tests/tts', {
        method: 'POST',
        body: JSON.stringify({
          text: SPEAKING_PARTS[part],
          voice: 'Kore',
        }),
      });
      setExaminerAudioUrl(res.audioUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'TTS audio error');
    }
  }

  async function startRecording() {
    setError(null);
    setResult(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/ogg';
      const recorder = new MediaRecorder(stream, { mimeType });
      const recordedPart = part;
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const durationSeconds = Math.max(
          1,
          Math.round((Date.now() - recordStartedAtRef.current) / 1000),
        );
        const blob = new Blob(chunksRef.current, { type: mimeType });
        await uploadAndSubmit(blob, mimeType, durationSeconds, recordedPart);
      };
      mediaRecorderRef.current = recorder;
      setRecordSeconds(0);
      recordStartedAtRef.current = Date.now();
      recorder.start();
      setRecording(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mikrofon ruxsati kerak');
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
    recordedPart: typeof part,
  ) {
    setStatus('UPLOADING');
    try {
      if (blob.size < 100) {
        throw new Error("Yozuv juda qisqa yoki bo'sh. Qayta yozib ko'ring.");
      }
      const presigned = await apiFetch<{ uploadUrl: string; objectKey: string }>(
        '/submissions/speaking/presign',
        {
          method: 'POST',
          body: JSON.stringify({
            mimeType,
            // Must equal the bytes actually sent: the upload URL is signed for this exact size.
            fileSizeBytes: blob.size,
            durationSeconds,
          }),
        },
      );

      const upload = await fetch(presigned.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType },
        body: blob,
      });
      if (!upload.ok) {
        throw new Error(`Audio yuklanmadi (HTTP ${upload.status}). Qayta urinib ko'ring.`);
      }

      const sub = await apiFetch<{ submissionId: string; status: string }>(
        '/submissions/speaking',
        {
          method: 'POST',
          body: JSON.stringify({
            part: recordedPart,
            questionPrompt: SPEAKING_PARTS[recordedPart],
            audioObjectKey: presigned.objectKey,
            audioMimeType: mimeType,
            durationSeconds,
            feedbackLanguage: 'uz',
          }),
        },
      );
      setSubmissionId(sub.submissionId);
      setStatus(sub.status);
    } catch (err) {
      setStatus(null);
      setError(err instanceof Error ? err.message : 'Upload failed');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Speaking Mock (Parts 1–3)</h1>
          <p className="text-xs text-slate-500">{AI_SCORE_DISCLAIMER}</p>
        </div>
        <div className="flex gap-2">
          {(['PART_1', 'PART_2', 'PART_3'] as const).map((p) => (
            <Button
              key={p}
              size="sm"
              variant={part === p ? 'primary' : 'outline'}
              onClick={() => {
                setPart(p);
                setPrepSeconds(60);
                setPrepping(false);
              }}
            >
              {p.replace('_', ' ')}
            </Button>
          ))}
        </div>
      </div>

      <Card className="space-y-4">
        <Badge tone="teal">{part.replace('_', ' ')} Cue Card</Badge>
        <p className="text-base font-medium leading-relaxed">{SPEAKING_PARTS[part]}</p>

        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="outline" onClick={playExaminerQuestion}>
            Savolni tinglash (Examiner TTS)
          </Button>
          {part === 'PART_2' && (
            <Button size="sm" variant="outline" onClick={() => setPrepping((v) => !v)}>
              1-min Tayyorgarlik ({prepSeconds}s)
            </Button>
          )}
        </div>

        {examinerAudioUrl && (
          <audio controls preload="none" src={examinerAudioUrl} className="w-full" />
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          {!recording ? (
            <Button onClick={startRecording}>Javobni yozish (Record)</Button>
          ) : (
            <Button variant="danger" onClick={stopRecording}>
              To‘xtatish va yuborish ({recordSeconds}s)
            </Button>
          )}
          {status && <Badge tone="neutral">Status: {status}</Badge>}
        </div>

        {error && <p className="text-sm text-rose-600">{error}</p>}
      </Card>

      {result && (
        <div className="space-y-4">
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <BandPill band={result.overallBand} label="Speaking Estimate" />
              <div className="flex gap-2 text-xs">
                <Badge>Filler words: {result.feedback.fillerWordsCount}</Badge>
                <Badge>Speed: {Math.round(result.feedback.speakingRateWpm)} WPM</Badge>
              </div>
            </div>
            <p className="text-sm">{result.feedback.summary}</p>
            <p className="text-xs text-slate-500">{AI_SCORE_DISCLAIMER}</p>
          </Card>

          <Card className="space-y-2">
            <h3 className="text-base font-bold">Transcript &amp; Issues</h3>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {result.feedback.transcript}
            </p>
            <div className="space-y-2 pt-2">
              {result.feedback.transcriptIssues.map((iss, i) => (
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
          </Card>
        </div>
      )}
    </div>
  );
}
