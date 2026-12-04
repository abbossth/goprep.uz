'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useTranslations } from 'next-intl';
import type { LiveServerMessage, Session } from '@google/genai';
import { Mic, MicOff, PhoneOff, Sparkles, X } from 'lucide-react';
import { SET_MOOD_TOOL_NAME, USTOZ_MOODS, type TutorPersona, type UstozMood } from '@goprep/shared';
import { buttonClass, cn } from '@goprep/ui';
import { UstozFace, type FaceMood } from '@/components/brand/UstozFace';
import { useFaceQuirks } from '@/components/ustoz/useFaceQuirks';
import { ApiError, apiFetch } from '@/lib/api-client';
import {
  bytesToBase64,
  NearSpeakerGate,
  startMicCapture,
  type MicCapture,
  type PcmPlayer,
  type PrimedVoiceAudio,
} from './live-audio';
import { playQuirkSound, useQuirkSounds } from './quirk-sounds';

interface VoiceSession {
  sessionId: string;
  token: string;
  model: string;
  maxSeconds: number;
}

interface Turn {
  role: 'user' | 'assistant';
  text: string;
}

type Phase = 'connecting' | 'live' | 'ending' | 'ended' | 'error';

/** Mic chunks below this level are not sent while Ustoz talks, so echo cannot interrupt it. */
const BARGE_IN_LEVEL = 0.05;
const USER_TALKING_LEVEL = 0.035;
const REST_MOTION = {
  t: 0,
  sway: 0,
  mouth: 0,
  nod: 0,
  browLift: 0,
  lid: 0,
  wide: 0,
  round: 0,
  paused: false,
  pace: 0,
  awaiting: false,
};

const POKE_WINDOW_MS = 3000;
const IDLE_SLEEP_MS = 20_000;

/**
 * Quick reactions read from what Ustoz is saying right now, so the face moves with the words
 * between the model's own set_mood calls (a laugh, a disgusted "Tfu!", a gasp).
 */
const SPEECH_CUES: Array<{ pattern: RegExp; mood: UstozMood }> = [
  { pattern: /\b(ha-?ha|xa-?xa|he-?he|hi-?hi|ха-?ха|хе-?хе)/i, mood: 'laughing' },
  { pattern: /(tfu+|тьфу|uyat|блин|капец|dahshat)/i, mood: 'angry' },
  { pattern: /\b(vo+y|wow|ого|nahotki|rostdanmi|really\?)/i, mood: 'surprised' },
  { pattern: /\b(hmm+|xmm+|хмм+|o['‘’]ylab ko['‘’]r)/i, mood: 'thinking' },
  { pattern: /\b(bravo|zo['‘’]r|ajoyib|excellent|молодец|qoyil)/i, mood: 'proud' },
  { pattern: /\b(afsus|attang|eh+,)/i, mood: 'sad' },
  { pattern: /(ho['‘’]ng|voy[- ]?dod|yig['‘’]la|\bsob\b|у-у-у)/i, mood: 'crying' },
];
const REACTION_MS = 2400;
/** A new expression must hold this long before the next one may replace it. */
const MOOD_DWELL_MS = 1700;
const CALM_MOODS = new Set<FaceMood>(['idle', 'talking', 'listening']);
const ESCALATE: Partial<Record<UstozMood, UstozMood>> = { annoyed: 'angry', angry: 'furious' };

function cueFor(text: string): UstozMood | null {
  for (const cue of SPEECH_CUES) if (cue.pattern.test(text)) return cue.mood;
  return null;
}

/** An "angry" cue escalates an already irritated owl, and only annoys a calm one. */
function reactionMood(reaction: UstozMood, base: UstozMood): UstozMood {
  if (reaction !== 'angry') return reaction;
  if (base === 'furious') return 'furious';
  return ESCALATE[base] ?? 'annoyed';
}

function isUstozMood(value: unknown): value is UstozMood {
  return typeof value === 'string' && (USTOZ_MOODS as readonly string[]).includes(value);
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function VoiceRoom({
  persona,
  locale,
  primed,
  onClose,
  onOpenTranscript,
}: {
  persona: TutorPersona;
  /** Audio created inside the tap that opened the room (required by iOS); null if unsupported. */
  primed: PrimedVoiceAudio | null;
  locale: string;
  onClose: () => void;
  onOpenTranscript?: (conversationId: string) => void;
}) {
  const t = useTranslations('tutor.voice');
  const tTutor = useTranslations('tutor');

  const [phase, setPhase] = useState<Phase>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [emotion, setEmotion] = useState<UstozMood>('neutral');
  const [reaction, setReaction] = useState<UstozMood | null>(null);
  const [motion, setMotion] = useState(REST_MOTION);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const reactionTimer = useRef<number | null>(null);
  const owlRef = useRef<HTMLDivElement>(null);
  const [touchMood, setTouchMood] = useState<FaceMood | null>(null);
  const [sleepy, setSleepy] = useState(false);
  /** Set once Ustoz has said he is bored and dozed off; the student's voice wakes him. */
  const dozingRef = useRef(false);
  const wrapUpRef = useRef<() => number>(() => 0);
  const [pointerLook, setPointerLook] = useState<{ x: number; y: number; at: number } | null>(null);
  const touchTimer = useRef<number | null>(null);
  const holdTimer = useRef<number | null>(null);
  const heldRef = useRef(false);
  const pokesRef = useRef<number[]>([]);
  const lastActivityRef = useRef(Date.now());
  const lastPokeNoticeRef = useRef(0);
  const [levels, setLevels] = useState({ out: 0, in: 0 });
  const [speaking, setSpeaking] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [muted, setMuted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [maxSeconds, setMaxSeconds] = useState(300);
  const [captions, setCaptions] = useState<{ assistant: string; user: string }>({
    assistant: '',
    user: '',
  });
  const [result, setResult] = useState<{
    conversationId: string | null;
    durationSeconds: number;
    earnedXp: boolean;
  } | null>(null);

  const sessionRef = useRef<Session | null>(null);
  const voiceRef = useRef<VoiceSession | null>(null);
  const micRef = useRef<MicCapture | null>(null);
  const playerRef = useRef<PcmPlayer | null>(null);
  const inLevelRef = useRef(0);
  const turnsRef = useRef<Turn[]>([]);
  const openRoleRef = useRef<Turn['role'] | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const endingRef = useRef(false);

  const appendTurn = useCallback((role: Turn['role'], text: string) => {
    if (!text) return;
    const turns = turnsRef.current;
    const last = turns[turns.length - 1];
    if (last && last.role === role && openRoleRef.current === role) {
      last.text += text;
    } else {
      turns.push({ role, text: text.trimStart() });
    }
    openRoleRef.current = role;
    if (role === 'assistant') {
      const cue = cueFor(text);
      if (cue) {
        setReaction(cue);
        if (reactionTimer.current) window.clearTimeout(reactionTimer.current);
        reactionTimer.current = window.setTimeout(() => setReaction(null), REACTION_MS);
      }
    }
    const current = turns[turns.length - 1]!.text;
    setCaptions((prev) =>
      role === 'assistant'
        ? { assistant: current, user: prev.user }
        : { assistant: '', user: current },
    );
  }, []);

  const teardown = useCallback(() => {
    micRef.current?.stop();
    micRef.current = null;
    primed?.dispose();
    try {
      sessionRef.current?.close();
    } catch {
      // already closed
    }
    sessionRef.current = null;
    playerRef.current?.close();
    playerRef.current = null;
  }, [primed]);

  const finish = useCallback(async () => {
    if (endingRef.current) return;
    endingRef.current = true;
    setPhase('ending');
    teardown();
    const voice = voiceRef.current;
    const durationSeconds = startedAtRef.current
      ? Math.round((Date.now() - startedAtRef.current) / 1000)
      : 0;
    if (!voice) {
      setPhase('ended');
      return;
    }
    const transcript = turnsRef.current
      .map((turn) => ({ role: turn.role, text: turn.text.trim().slice(0, 2000) }))
      .filter((turn) => turn.text.length > 0)
      .slice(-200);
    try {
      const res = await apiFetch<{
        conversationId: string | null;
        durationSeconds: number;
        earnedXp: boolean;
      }>(`/tutor/voice/session/${voice.sessionId}/finish`, {
        method: 'POST',
        body: JSON.stringify({ transcript, durationSeconds, title: t('conversationTitle') }),
      });
      setResult(res);
    } catch {
      setResult({ conversationId: null, durationSeconds, earnedXp: false });
    }
    setPhase('ended');
  }, [t, teardown]);

  const handleMessage = useCallback(
    (message: LiveServerMessage) => {
      const content = message.serverContent;
      if (content?.interrupted) {
        playerRef.current?.interrupt();
        openRoleRef.current = null;
      }
      for (const part of content?.modelTurn?.parts ?? []) {
        if (!part.inlineData?.data) continue;
        const player = playerRef.current;
        // A new reply: let the current habit (a bubble, a burp, a note) end naturally first.
        if (player && !player.isPlaying) player.holdStart(Math.min(1000, wrapUpRef.current()));
        player?.enqueue(part.inlineData.data);
      }
      if (content?.inputTranscription?.text) appendTurn('user', content.inputTranscription.text);
      if (content?.outputTranscription?.text)
        appendTurn('assistant', content.outputTranscription.text);
      if (content?.turnComplete) {
        openRoleRef.current = null;
        // Big reactions fade once the line is delivered; anger lingers on purpose.
        setEmotion((current) =>
          current === 'laughing' ? 'happy' : current === 'surprised' ? 'neutral' : current,
        );
      }

      const calls = message.toolCall?.functionCalls ?? [];
      if (calls.length > 0) {
        for (const call of calls) {
          if (call.name === SET_MOOD_TOOL_NAME && isUstozMood(call.args?.mood)) {
            setEmotion(call.args.mood);
          }
        }
        sessionRef.current?.sendToolResponse({
          functionResponses: calls.map((call) => ({
            id: call.id,
            name: call.name,
            response: { result: 'ok' },
          })),
        });
      }
    },
    [appendTurn],
  );

  // Connect once on mount: microphone first (no quota is spent if it is refused), then the
  // server session, then Gemini Live.
  useEffect(() => {
    let cancelled = false;

    async function connect() {
      // Fresh state per mount (React may mount twice in development).
      endingRef.current = false;
      turnsRef.current = [];
      voiceRef.current = null;

      // Let a development double-mount cancel before touching the primed audio.
      await Promise.resolve();
      if (cancelled) return;
      if (!primed) {
        setError(t('errors.unsupported'));
        setPhase('error');
        return;
      }
      const player = primed.player;
      playerRef.current = player;

      let mic: MicCapture;
      try {
        const stream = await primed.stream;
        if (cancelled) return;
        // Only the person near the mic gets through; background talk becomes silence.
        const gate = new NearSpeakerGate();
        mic = await startMicCapture(
          primed.captureCtx,
          stream,
          (pcm) => {
            const session = sessionRef.current;
            if (!session) return;
            if (playerRef.current?.isPlaying && inLevelRef.current < BARGE_IN_LEVEL) return;
            for (const chunk of gate.process(pcm)) {
              session.sendRealtimeInput({
                audio: { data: bytesToBase64(chunk), mimeType: 'audio/pcm;rate=16000' },
              });
            }
          },
          (level) => {
            inLevelRef.current = level;
          },
        );
      } catch {
        if (!cancelled) {
          setError(t('errors.mic'));
          setPhase('error');
          teardown();
        }
        return;
      }
      if (cancelled) return mic.stop();
      micRef.current = mic;

      let voice: VoiceSession;
      try {
        voice = await apiFetch<VoiceSession>('/tutor/voice/session', {
          method: 'POST',
          body: JSON.stringify({ persona, locale }),
        });
      } catch (err) {
        if (cancelled) return;
        const code = err instanceof ApiError ? err.code : undefined;
        setError(
          code === 'VOICE_DAILY_LIMIT'
            ? t('errors.daily')
            : code === 'QUOTA_EXCEEDED'
              ? t('errors.quota')
              : t('errors.generic'),
        );
        setPhase('error');
        teardown();
        return;
      }
      voiceRef.current = voice;
      if (cancelled) return void finish();
      setMaxSeconds(voice.maxSeconds);

      try {
        const { GoogleGenAI } = await import('@google/genai');
        const ai = new GoogleGenAI({ apiKey: voice.token, httpOptions: { apiVersion: 'v1alpha' } });
        const session = await ai.live.connect({
          model: voice.model,
          config: {},
          callbacks: {
            onmessage: handleMessage,
            onerror: () => {
              if (!endingRef.current) {
                setError(t('errors.dropped'));
                void finish();
              }
            },
            onclose: () => {
              if (!endingRef.current) void finish();
            },
          },
        });
        if (cancelled || endingRef.current) {
          session.close();
          return;
        }
        sessionRef.current = session;
        startedAtRef.current = Date.now();
        setPhase('live');
        session.sendClientContent({
          turns: [
            {
              role: 'user',
              parts: [{ text: '(The student has just joined the voice room. Begin now.)' }],
            },
          ],
          turnComplete: true,
        });
      } catch {
        if (cancelled) return;
        setError(t('errors.generic'));
        void finish().then(() => setPhase('error'));
      }
    }

    void connect();
    return () => {
      cancelled = true;
      // A server session was opened: close it properly so the transcript and XP are saved.
      if (voiceRef.current && !endingRef.current) void finish();
      // Only release audio this mount actually took over (not a dev double-mount's first pass).
      else if (playerRef.current) teardown();
    };
    // Mount-only: persona and locale are fixed for the life of a room.
  }, []);

  // Audio levels drive the beak and the listening glow.
  useEffect(() => {
    if (phase !== 'live') return;
    let frame = 0;
    let tick = 0;
    let sway = 0;
    let mouth = 0;
    // Prosody followers: syllable beats drive a springy nod, the beat rate is the pace,
    // silences inside a reply are pauses, and loud accents flash the brows.
    let avg = 0;
    let wasAbove = false;
    let lastBeat = 0;
    const beats: number[] = [];
    let nod = 0;
    let nodV = 0;
    let brow = 0;
    let lid = 0;
    let wide = 0;
    let round = 0;
    let quietMs = 0;
    // Listening: a small acknowledging nod when the student finishes a phrase, then a
    // "thinking" look until Ustoz answers.
    let userMs = 0;
    let afterUserMs = 0;
    let awaitingSince = 0;
    let lastNow = performance.now();
    const loop = () => {
      tick++;
      if (tick % 2 === 0) {
        const player = playerRef.current;
        const out = player?.level() ?? 0;
        const playing = Boolean(player?.isPlaying);
        const now = performance.now();
        const dt = Math.min(100, now - lastNow);
        lastNow = now;
        setLevels((prev) => ({ out: prev.out * 0.4 + out * 0.6, in: inLevelRef.current }));
        setSpeaking(playing);
        setAudioBlocked(player ? !player.running : false);
        // Slow followers of the voice level: the head drifts with the voice instead of jittering.
        sway += (out - sway) * 0.06;
        mouth += (out - mouth) * 0.35;

        const above = playing && out > Math.max(0.08, avg * 1.25);
        if (above && !wasAbove && now - lastBeat > 120) {
          lastBeat = now;
          beats.push(now);
          nodV += 0.6 + out * 1.4;
          if (out > 0.35 && out > avg * 1.7) brow = 1;
        }
        wasAbove = above;
        avg += (out - avg) * 0.05;
        while (beats.length > 0 && now - beats[0]! > 2000) beats.shift();
        const pace = beats.length / 2;

        quietMs = playing && out < 0.03 ? quietMs + dt : 0;
        const paused = quietMs > 280;

        const userVoice = !playing && inLevelRef.current > USER_TALKING_LEVEL;
        if (userVoice) {
          userMs += dt;
          afterUserMs = 0;
          awaitingSince = 0;
        } else if (userMs > 0) {
          afterUserMs += dt;
          if (afterUserMs > 300) {
            if (userMs > 500) {
              nodV += 0.5;
              awaitingSince = now;
            }
            userMs = 0;
          }
        }
        if (playing) awaitingSince = 0;
        const awaiting = awaitingSince > 0 && now - awaitingSince < 4000;

        nodV = nodV * 0.8 - nod * 0.18;
        nod += nodV;
        brow *= 0.88;
        const lidTarget = !playing || paused ? 0 : pace < 2.2 ? 0.35 : pace > 4.5 ? -0.2 : 0;
        lid += (lidTarget - lid) * 0.08;
        const bright = playing ? (player?.brightness() ?? 0.3) : 0.3;
        const voiced = out > 0.08 ? 1 : 0;
        wide += (Math.min(1, Math.max(0, (bright - 0.28) * 3)) * voiced - wide) * 0.3;
        round += (Math.min(1, Math.max(0, (0.2 - bright) * 5)) * voiced - round) * 0.3;

        setMotion({
          t: now / 1000,
          sway,
          mouth,
          nod,
          browLift: Math.max(brow, paused ? 0.45 : awaiting ? 0.3 : 0),
          lid,
          wide,
          round,
          paused,
          pace,
          awaiting,
        });
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [phase]);

  // Session clock; the server-issued token also expires at the cap.
  useEffect(() => {
    if (phase !== 'live') return;
    const id = window.setInterval(() => {
      const started = startedAtRef.current;
      if (!started) return;
      const seconds = Math.round((Date.now() - started) / 1000);
      setElapsed(seconds);
      if (seconds >= maxSeconds) void finish();
    }, 500);
    return () => window.clearInterval(id);
  }, [phase, maxSeconds, finish]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (phase === 'live') void finish();
      else if (phase === 'ended' || phase === 'error') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, finish, onClose]);

  // Eyes wander a little between lines, like a real face.
  useEffect(() => {
    if (phase !== 'live') return;
    let id = 0;
    const wander = () => {
      setLook({ x: (Math.random() - 0.5) * 5, y: (Math.random() - 0.5) * 2.5 });
      id = window.setTimeout(wander, 2600 + Math.random() * 3400);
    };
    wander();
    return () => window.clearTimeout(id);
  }, [phase]);

  useEffect(
    () => () => {
      if (reactionTimer.current) window.clearTimeout(reactionTimer.current);
      if (touchTimer.current) window.clearTimeout(touchTimer.current);
      if (holdTimer.current) window.clearTimeout(holdTimer.current);
    },
    [],
  );

  function flashMood(next: FaceMood, ms: number) {
    setTouchMood(next);
    if (touchTimer.current) window.clearTimeout(touchTimer.current);
    touchTimer.current = window.setTimeout(() => setTouchMood(null), ms);
  }

  function wake() {
    lastActivityRef.current = Date.now();
    dozingRef.current = false;
    setSleepy(false);
  }

  /** Repeated pokes make Ustoz say something about it (rarely, and never over his own speech). */
  function notifyPokes(count: number) {
    const session = sessionRef.current;
    if (!session || phase !== 'live' || playerRef.current?.isPlaying) return;
    if (Date.now() - lastPokeNoticeRef.current < 12_000) return;
    lastPokeNoticeRef.current = Date.now();
    session.sendClientContent({
      turns: [
        {
          role: 'user',
          parts: [
            {
              text: `(The student keeps poking your face on the screen: ${count} pokes in a row. React in character in one very short line, then continue the lesson.)`,
            },
          ],
        },
      ],
      turnComplete: true,
    });
  }

  function poke() {
    wake();
    const now = Date.now();
    pokesRef.current = [...pokesRef.current.filter((t) => now - t < POKE_WINDOW_MS), now];
    const count = pokesRef.current.length;
    const next: FaceMood =
      count >= 5 ? 'furious' : count >= 3 ? 'angry' : count === 2 ? 'annoyed' : 'surprised';
    flashMood(next, count >= 3 ? 2400 : 1100);
    playQuirkSound(playerRef.current?.context, 'boing');
    owlRef.current?.animate(
      [
        { transform: 'scale(1, 1)' },
        { transform: 'scale(1.08, 0.9) translateY(8px)' },
        { transform: 'scale(0.96, 1.05) translateY(-4px)' },
        { transform: 'scale(1, 1)' },
      ],
      { duration: 320, easing: 'cubic-bezier(.3,1.4,.5,1)' },
    );
    if (count >= 3) notifyPokes(count);
  }

  function onFacePointerDown() {
    wake();
    heldRef.current = false;
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    // Press and hold = petting.
    holdTimer.current = window.setTimeout(() => {
      heldRef.current = true;
      setTouchMood('happy');
      if (touchTimer.current) window.clearTimeout(touchTimer.current);
    }, 550);
  }

  function onFacePointerUp() {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    if (heldRef.current) {
      heldRef.current = false;
      flashMood('happy', 900);
      return;
    }
    poke();
  }

  function onFacePointerCancel() {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    if (heldRef.current) {
      heldRef.current = false;
      flashMood('happy', 600);
    }
  }

  /** The eyes follow the pointer anywhere in the room. */
  function onRoomPointerMove(event: ReactPointerEvent) {
    const rect = owlRef.current?.getBoundingClientRect();
    if (!rect) return;
    const dx = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const dy = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    setPointerLook({
      x: Math.max(-1, Math.min(1, dx)) * 9,
      y: Math.max(-1, Math.min(1, dy)) * 6,
      at: Date.now(),
    });
  }

  /** iOS can start suspended or get interrupted (calls, Siri); a tap brings sound back. */
  function enableSound() {
    void playerRef.current?.resume();
    void primed?.captureCtx.resume().catch(() => undefined);
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    micRef.current?.setMuted(next);
  }

  const userTalking = !muted && levels.in > USER_TALKING_LEVEL && !speaking;
  const shouting = speaking && levels.out > 0.7 ? ESCALATE[emotion] : undefined;
  const displayEmotion: UstozMood =
    phase === 'live'
      ? reaction
        ? reactionMood(reaction, emotion)
        : (shouting ?? emotion)
      : 'neutral';
  // Dozes off after a long silence; any voice or touch wakes it.
  useEffect(() => {
    if (!speaking && !userTalking) return;
    lastActivityRef.current = Date.now();
    // His own "I'm bored" line does not wake him; the student does.
    if (speaking && dozingRef.current) return;
    dozingRef.current = false;
    setSleepy(false);
  }, [speaking, userTalking]);
  useEffect(() => {
    if (phase !== 'live') return;
    const id = window.setInterval(() => {
      if (dozingRef.current || Date.now() - lastActivityRef.current <= IDLE_SLEEP_MS) return;
      if (playerRef.current?.isPlaying) return;
      dozingRef.current = true;
      setSleepy(true);
      // He yawns and says he is bored in his own voice, and wakes up startled next time.
      sessionRef.current?.sendClientContent({
        turns: [
          {
            role: 'user',
            parts: [
              {
                text: '(The student has been silent for a while. Yawn audibly and say in one very short line, in character, that you are bored, then doze off. The next time the student speaks, first act startled as if they woke you up and deny that you were sleeping, in a few words, then answer them.)',
              },
            ],
          },
        ],
        turnComplete: true,
      });
    }, 2000);
    return () => window.clearInterval(id);
  }, [phase]);

  const owlMood: FaceMood =
    phase === 'connecting'
      ? 'thinking'
      : phase === 'ended'
        ? result?.earnedXp
          ? 'proud'
          : 'happy'
        : phase === 'error'
          ? 'sad'
          : (touchMood ??
            (sleepy
              ? 'sleepy'
              : displayEmotion !== 'neutral'
                ? displayEmotion
                : speaking
                  ? 'talking'
                  : userTalking
                    ? 'listening'
                    : 'idle'));
  // Expressions hold for a moment instead of flickering with every word; touches and
  // phase changes still show at once.
  const [faceMood, setFaceMood] = useState<FaceMood>(owlMood);
  const faceChangedAt = useRef(0);
  const immediateMood = touchMood !== null || phase !== 'live';
  useEffect(() => {
    if (owlMood === faceMood) return;
    const calmSwap = CALM_MOODS.has(owlMood) && CALM_MOODS.has(faceMood);
    const wait =
      immediateMood || calmSwap
        ? 0
        : Math.max(180, MOOD_DWELL_MS - (Date.now() - faceChangedAt.current));
    const id = window.setTimeout(() => {
      setFaceMood(owlMood);
      faceChangedAt.current = Date.now();
    }, wait);
    return () => window.clearTimeout(id);
  }, [owlMood, faceMood, immediateMood]);

  // A soft settle when the expression really changes (not between idle, talking and listening).
  const lastMoodRef = useRef(faceMood);
  useEffect(() => {
    const previous = lastMoodRef.current;
    lastMoodRef.current = faceMood;
    if (previous === faceMood || (CALM_MOODS.has(previous) && CALM_MOODS.has(faceMood))) return;
    owlRef.current?.animate(
      [
        { transform: 'scale(1, 1)' },
        { transform: 'scale(1.025, 0.975) translateY(2px)' },
        { transform: 'scale(1, 1)' },
      ],
      { duration: 600, easing: 'cubic-bezier(.4,0,.2,1)' },
    );
  }, [faceMood]);

  // Idle habits (gum, bubble, burp) only while Ustoz is calm and nobody is talking.
  // Every character keeps busy while the student talks, in its own way: rude ones chew, pop,
  // burp and yawn; the examiner takes notes; the others chew gum now and then.
  const rude = persona === 'hot_tempered' || persona === 'uncensored';
  const quirkSet = rude ? 'rude' : persona === 'strict_examiner' ? 'examiner' : 'calm';
  const { quirk, wrapUp } = useFaceQuirks(
    phase === 'live' && !speaking && touchMood === null && !sleepy,
    () =>
      owlRef.current?.animate(
        [
          { transform: 'scale(1, 1)' },
          { transform: 'scale(1.04, 0.95) translateY(3px)' },
          { transform: 'scale(1, 1)' },
        ],
        { duration: 380, easing: 'cubic-bezier(.4,0,.2,1)' },
      ),
    rude
      ? { firstMs: [3000, 6000], everyMs: [7000, 14000], set: quirkSet }
      : { firstMs: [5000, 9000], everyMs: [10000, 18000], set: quirkSet },
  );
  wrapUpRef.current = wrapUp;
  useQuirkSounds(quirk, () => playerRef.current?.context);

  const clock = motion.t;
  // Calm, breathing motion: a slow sway that grows a little with the voice.
  const sway = motion.sway;
  // Speaking: a springy nod on every beat; a pause freezes the sway and tilts the head
  // (suspense), and a heated pause leans in.
  const talkingLive = phase === 'live' && speaking;
  const heated = faceMood === 'angry' || faceMood === 'furious' || faceMood === 'annoyed';
  const pausedNow = talkingLive && motion.paused;
  const headBob =
    (pausedNow ? 0 : Math.sin(clock * 1.1) * 1.8) -
    sway * 4 +
    (phase === 'live' ? motion.nod * 2.6 : 0);
  const headTilt =
    (pausedNow ? (heated ? -2 : 4) : Math.sin(clock * 0.7) * (1.2 + sway * 3)) +
    (talkingLive ? motion.nod * (motion.pace > 4.5 ? 0.9 : 0.4) : 0) +
    (userTalking ? -4 : faceMood === 'thinking' ? 5 : faceMood === 'sleepy' ? -3 : 0);
  const headScale =
    1 +
    Math.sin(clock * 1.1) * 0.006 +
    sway * 0.015 +
    (pausedNow && heated ? 0.035 : 0) +
    (talkingLive && motion.pace < 2.2 && !pausedNow ? 0.012 : 0);
  const followPointer = pointerLook && Date.now() - pointerLook.at < 2500 ? pointerLook : null;
  const gaze =
    followPointer ??
    (userTalking
      ? { x: -1, y: 2.5 }
      : pausedNow
        ? heated
          ? { x: 0, y: 1 }
          : { x: look.x >= 0 ? 6 : -6, y: -5 }
        : speaking
          ? { x: look.x * 0.3, y: 0 }
          : phase === 'live' && motion.awaiting
            ? { x: 5, y: -5 }
            : look);

  // The room stays the same colour; only Ustoz's face shows the mood.
  // The room is a light card inside the page, not a dark full-screen takeover.
  const light = true;
  const remaining = maxSeconds - elapsed;

  const status =
    phase === 'connecting'
      ? t('connecting')
      : phase === 'ending'
        ? t('saving')
        : muted
          ? t('muted')
          : speaking
            ? t('speaking')
            : userTalking
              ? t('listening')
              : t('yourTurn');

  const personaLabel =
    persona === 'auto'
      ? tTutor('personaAuto')
      : persona === 'strict_examiner'
        ? tTutor('personaStrict')
        : persona === 'hot_tempered'
          ? tTutor('personaHot')
          : persona === 'motivational'
            ? tTutor('personaMotivational')
            : persona === 'uncensored'
              ? tTutor('personaUncensored')
              : tTutor('personaFriendly');

  return (
    <div
      role="region"
      aria-label={t('title')}
      onPointerMove={onRoomPointerMove}
      className={cn(
        'relative flex h-[min(80vh,46rem)] min-h-[32rem] flex-col overflow-hidden rounded-4xl bg-white shadow-xl shadow-slate-900/5 ring-1 ring-slate-200/80',
        light ? 'text-ink-900' : 'text-white',
      )}
    >
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,#f1f5f9_0%,#ffffff_55%,#ffffff_100%)]"
      />
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="animate-orb absolute -left-24 top-10 h-80 w-80 rounded-full bg-sky-300/15 blur-3xl" />
        <div
          className="animate-orb absolute -right-24 bottom-24 h-96 w-96 rounded-full bg-brand-300/15 blur-3xl"
          style={{ animationDelay: '1.2s' }}
        />
      </div>

      {/* top bar */}
      <div className="relative flex items-center justify-between gap-3 px-4 pt-4 sm:px-6">
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold backdrop-blur',
            light ? 'bg-black/10' : 'bg-white/15',
          )}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {personaLabel}
        </span>
        {phase === 'live' ? (
          <span
            className={cn(
              'rounded-full px-3.5 py-1.5 font-mono text-sm font-bold tabular-nums backdrop-blur',
              light ? 'bg-black/10' : 'bg-white/15',
              remaining <= 30 && 'animate-pulse bg-red-500/80 text-white',
            )}
            aria-label={t('timeLeft')}
          >
            {formatClock(remaining)}
          </span>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => (phase === 'live' ? void finish() : onClose())}
          aria-label={t('close')}
          className={cn(
            'grid h-10 w-10 cursor-pointer place-items-center rounded-full backdrop-blur transition-colors',
            light ? 'bg-black/10 hover:bg-black/20' : 'bg-white/15 hover:bg-white/25',
          )}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* stage */}
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden px-5">
        <div className="relative">
          <div
            aria-hidden
            className={cn(
              'absolute inset-6 rounded-full blur-2xl transition-transform duration-500 ease-out',
              light ? 'bg-slate-200/70' : 'bg-white/25',
            )}
            style={{
              transform: `scale(${1 + Math.min(0.3, userTalking ? levels.in * 1.5 : motion.sway * 1.8)})`,
            }}
          />
          <div
            className="relative"
            style={{
              transform: `translateY(${headBob.toFixed(2)}px) rotate(${headTilt.toFixed(2)}deg) scale(${headScale.toFixed(3)})`,
              transformOrigin: '50% 90%',
              // Short while talking so beat nods stay crisp; softer otherwise.
              transition: `transform ${talkingLive ? 110 : 250}ms ease-out`,
            }}
          >
            <div
              ref={owlRef}
              role="button"
              tabIndex={0}
              aria-label={t('poke')}
              onPointerDown={onFacePointerDown}
              onPointerUp={onFacePointerUp}
              onPointerLeave={onFacePointerCancel}
              onPointerCancel={onFacePointerCancel}
              onDoubleClick={() => flashMood('laughing', 1600)}
              onContextMenu={(e) => e.preventDefault()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  poke();
                }
              }}
              className="cursor-pointer touch-manipulation select-none outline-none [-webkit-tap-highlight-color:transparent] focus-visible:rounded-[3rem] focus-visible:ring-4 focus-visible:ring-white/40"
              style={{ transformOrigin: '50% 95%', WebkitTouchCallout: 'none' }}
            >
              <UstozFace
                mood={faceMood}
                quirk={quirk}
                mouthOpen={talkingLive ? motion.mouth : undefined}
                live={
                  phase === 'live'
                    ? {
                        browLift: motion.browLift,
                        lid: motion.lid,
                        wide: motion.wide,
                        round: motion.round,
                      }
                    : undefined
                }
                look={gaze}
                size={280}
                className={cn(
                  'h-[min(58vw,260px,32vh)] w-[min(58vw,260px,32vh)] drop-shadow-xl',
                  'text-ink-900',
                )}
              />
            </div>
          </div>
        </div>

        {phase === 'live' && !CALM_MOODS.has(faceMood) ? (
          <span
            key={faceMood}
            className={cn(
              'animate-fade-up mt-3 rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-wider',
              light ? 'bg-black/10' : 'bg-white/15',
            )}
          >
            {t(`moods.${faceMood}`)}
          </span>
        ) : null}

        <p
          className={cn('mt-4 text-sm font-semibold', light ? 'text-ink-900/70' : 'text-white/75')}
          aria-live="polite"
        >
          {phase === 'error' ? error : phase === 'ended' ? null : status}
        </p>

        {phase === 'live' && audioBlocked ? (
          <button
            type="button"
            onClick={enableSound}
            className={buttonClass('accent', 'md', 'mt-4 animate-pulse')}
          >
            {t('enableSound')}
          </button>
        ) : null}

        {/* captions: a fixed-height window that shows the latest lines and fades out above */}
        {phase === 'live' || phase === 'ending' ? (
          <div
            className="mt-4 flex h-[6.5rem] w-full max-w-xl shrink-0 flex-col justify-end gap-1.5 overflow-hidden text-center sm:h-[7.5rem]"
            style={{
              maskImage: 'linear-gradient(to bottom, transparent 0, #000 28%)',
              WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 28%)',
            }}
          >
            {captions.assistant ? (
              <p className="text-base font-semibold leading-snug text-balance sm:text-lg">
                {captions.assistant.length > 170
                  ? `…${captions.assistant.slice(-170)}`
                  : captions.assistant}
              </p>
            ) : null}
            {captions.user ? (
              <p
                className={cn(
                  'truncate text-xs italic sm:text-sm',
                  light ? 'text-ink-900/60' : 'text-white/60',
                )}
              >
                {t('you')}:{' '}
                {captions.user.length > 90 ? `…${captions.user.slice(-90)}` : captions.user}
              </p>
            ) : null}
          </div>
        ) : null}

        {phase === 'ended' ? (
          <div
            className={cn(
              'animate-fade-up mt-6 w-full max-w-sm rounded-3xl p-5 text-center backdrop-blur',
              light ? 'bg-white/60' : 'bg-white/10 ring-1 ring-white/15',
            )}
          >
            <p className="font-display text-xl font-extrabold">{t('endedTitle')}</p>
            <p className={cn('mt-1 text-sm', light ? 'text-ink-900/70' : 'text-white/75')}>
              {t('endedSummary', { duration: formatClock(result?.durationSeconds ?? 0) })}
            </p>
            {result?.earnedXp ? (
              <p className="mt-3 inline-flex rounded-full bg-accent-400 px-3 py-1 text-sm font-extrabold text-ink-900">
                +30 XP
              </p>
            ) : null}
            <div className="mt-5 grid gap-2">
              {result?.conversationId && onOpenTranscript ? (
                <button
                  type="button"
                  onClick={() => onOpenTranscript(result.conversationId!)}
                  className={buttonClass('accent', 'md')}
                >
                  {t('openTranscript')}
                </button>
              ) : null}
              <button type="button" onClick={onClose} className={buttonClass('secondary', 'md')}>
                {t('close')}
              </button>
            </div>
          </div>
        ) : null}

        {phase === 'error' ? (
          <button
            type="button"
            onClick={onClose}
            className={buttonClass('secondary', 'md', 'mt-6')}
          >
            {t('close')}
          </button>
        ) : null}
      </div>

      {/* controls */}
      {phase === 'live' || phase === 'connecting' ? (
        <div className="relative flex items-center justify-center gap-4 px-4 pb-6 pt-4">
          <button
            type="button"
            onClick={toggleMute}
            disabled={phase !== 'live'}
            aria-pressed={muted}
            aria-label={muted ? t('unmute') : t('mute')}
            className={cn(
              'grid h-14 w-14 cursor-pointer place-items-center rounded-full backdrop-blur transition-colors disabled:opacity-50',
              muted
                ? 'bg-ink-900 text-white'
                : light
                  ? 'bg-black/10 hover:bg-black/20'
                  : 'bg-white/15 hover:bg-white/25',
            )}
          >
            {muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
          </button>
          <button
            type="button"
            onClick={() => void finish()}
            className="inline-flex h-14 cursor-pointer items-center gap-2 rounded-full bg-red-500 px-7 font-bold text-white shadow-lg shadow-red-500/25 transition-colors hover:bg-red-600"
          >
            <PhoneOff className="h-5 w-5" />
            {t('end')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
