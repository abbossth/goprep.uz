'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { cn } from '@goprep/ui';
import { UstozFace, type FaceMood } from '@/components/brand/UstozFace';
import { useFaceQuirks } from './useFaceQuirks';
import { useQuirkSounds } from './quirk-sounds';

const POKE_WINDOW_MS = 3000;
const SLEEP_AFTER_MS = 25_000;
const HEATED = new Set<FaceMood>(['annoyed', 'angry', 'furious']);

const LINES = [
  'hover',
  'poke1',
  'poke2',
  'poke3',
  'poke5',
  'tickle',
  'hold',
  'wake',
  'sleep',
] as const;
type Line = (typeof LINES)[number];
const HOVER_VOICE_EVERY_MS = 20_000;

/**
 * The Ustoz face on the page, alive under the cursor: the eyes follow the pointer, hovering
 * cheers him up (or makes a grumpy persona smug), pokes escalate to fury, a press-and-hold or
 * a quick wiggle tickles him into laughter, and he dozes off when left alone. Short lines pop
 * up in a speech bubble, and sounds play once the visitor has clicked (browsers require it).
 */
export function InteractiveUstoz({
  mood,
  size = 200,
  className,
}: {
  /** The resting mood (the selected persona's face). */
  mood: FaceMood;
  size?: number;
  className?: string;
}) {
  const t = useTranslations('tutor.face');
  const locale = useLocale();
  const voiceLocale = locale === 'ru' || locale === 'en' ? locale : 'uz';
  // Recorded lines in Ustoz's voice (Gemini TTS, best of several takes), one per bubble.
  const clipsRef = useRef<Partial<Record<Line, HTMLAudioElement>>>({});
  const playingRef = useRef<HTMLAudioElement | null>(null);
  const interactedRef = useRef(false);
  const lastHoverVoiceRef = useRef(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const faceRef = useRef<HTMLDivElement>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [hover, setHover] = useState(false);
  const [flash, setFlash] = useState<FaceMood | null>(null);
  const [line, setLine] = useState<Line | null>(null);
  const [lineKey, setLineKey] = useState(0);
  const [sleeping, setSleeping] = useState(false);
  const flashTimer = useRef<number | undefined>(undefined);
  const lineTimer = useRef<number | undefined>(undefined);
  const holdTimer = useRef<number | undefined>(undefined);
  const heldRef = useRef(false);
  const pokesRef = useRef<number[]>([]);
  const lastMoveRef = useRef(Date.now());
  const wiggleRef = useRef<{ dir: number; turns: number[]; lastX: number }>({
    dir: 0,
    turns: [],
    lastX: 0,
  });

  const voice = useCallback((line: Line) => {
    // Browsers only allow sound after the visitor has interacted with the page.
    if (!interactedRef.current) return;
    if (line === 'hover') {
      if (Date.now() - lastHoverVoiceRef.current < HOVER_VOICE_EVERY_MS) return;
      lastHoverVoiceRef.current = Date.now();
    }
    const clip = clipsRef.current[line];
    if (!clip) return;
    if (playingRef.current && playingRef.current !== clip) playingRef.current.pause();
    clip.currentTime = 0;
    playingRef.current = clip;
    void clip.play().catch(() => undefined);
  }, []);

  const say = useCallback(
    (next: Line, ms = 1800) => {
      voice(next);
      window.clearTimeout(lineTimer.current);
      setLine(next);
      setLineKey((k) => k + 1);
      lineTimer.current = window.setTimeout(() => setLine(null), ms);
    },
    [voice],
  );

  const flashMood = useCallback((next: FaceMood, ms: number) => {
    window.clearTimeout(flashTimer.current);
    setFlash(next);
    flashTimer.current = window.setTimeout(() => setFlash(null), ms);
  }, []);

  const bounce = useCallback((keyframes: Keyframe[], duration = 320) => {
    faceRef.current?.animate(keyframes, {
      duration,
      easing: 'cubic-bezier(.3,1.4,.5,1)',
    });
  }, []);

  /** Sounds need an AudioContext created inside a click. */
  const ensureAudio = useCallback(() => {
    if (ctxRef.current || typeof window === 'undefined') return ctxRef.current;
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) ctxRef.current = new Ctor();
    return ctxRef.current;
  }, []);
  // The first click or key press anywhere on the page unlocks sound and preloads the lines.
  useEffect(() => {
    const unlock = () => {
      if (interactedRef.current) return;
      interactedRef.current = true;
      ensureAudio();
      for (const line of LINES) {
        const clip = new Audio(`/audio/ustoz/${voiceLocale}/${line}.m4a`);
        clip.preload = 'auto';
        clip.volume = 0.9;
        clipsRef.current[line] = clip;
      }
    };
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', unlock, { capture: true });
      window.removeEventListener('keydown', unlock, { capture: true });
    };
  }, [ensureAudio, voiceLocale]);

  useEffect(
    () => () => {
      playingRef.current?.pause();
      void ctxRef.current?.close().catch(() => undefined);
      window.clearTimeout(flashTimer.current);
      window.clearTimeout(lineTimer.current);
      window.clearTimeout(holdTimer.current);
    },
    [],
  );

  const wake = useCallback(() => {
    lastMoveRef.current = Date.now();
    setSleeping((was) => {
      if (was) {
        flashMood('surprised', 900);
        say('wake');
      }
      return false;
    });
  }, [flashMood, say]);

  // Eyes follow the pointer anywhere on the page; a quick wiggle over the face tickles.
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const box = wrapRef.current?.getBoundingClientRect();
      if (!box) return;
      wake();
      const dx = event.clientX - (box.left + box.width / 2);
      const dy = event.clientY - (box.top + box.height / 2);
      const clamp = (v: number) => Math.max(-9, Math.min(9, v));
      setLook({ x: clamp(dx / 45), y: clamp(dy / 55) });

      const inside =
        event.clientX >= box.left &&
        event.clientX <= box.right &&
        event.clientY >= box.top &&
        event.clientY <= box.bottom;
      if (!inside) return;
      const w = wiggleRef.current;
      const step = event.clientX - w.lastX;
      w.lastX = event.clientX;
      const dir = Math.sign(step);
      if (Math.abs(step) > 4 && dir !== 0 && dir !== w.dir) {
        w.dir = dir;
        const now = Date.now();
        w.turns = [...w.turns.filter((at) => now - at < 900), now];
        if (w.turns.length >= 6) {
          w.turns = [];
          flashMood('laughing', 1800);
          say('tickle');
          bounce(
            [
              { transform: 'rotate(0)' },
              { transform: 'rotate(-6deg)' },
              { transform: 'rotate(6deg)' },
              { transform: 'rotate(0)' },
            ],
            420,
          );
        }
      }
    };
    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
  }, [wake, flashMood, say, bounce]);

  // Dozes off when nobody moves the mouse for a while.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (Date.now() - lastMoveRef.current > SLEEP_AFTER_MS) {
        setSleeping((was) => {
          if (!was) say('sleep', 2200);
          return true;
        });
      }
    }, 2000);
    return () => window.clearInterval(id);
  }, [say]);

  function poke() {
    const now = Date.now();
    pokesRef.current = [...pokesRef.current.filter((at) => now - at < POKE_WINDOW_MS), now];
    const count = pokesRef.current.length;
    const next: FaceMood =
      count >= 5 ? 'furious' : count >= 3 ? 'angry' : count === 2 ? 'annoyed' : 'surprised';
    flashMood(next, count >= 3 ? 2400 : 1100);
    say(count >= 5 ? 'poke5' : count >= 3 ? 'poke3' : count === 2 ? 'poke2' : 'poke1');
    bounce([
      { transform: 'scale(1, 1)' },
      { transform: 'scale(1.08, 0.9) translateY(8px)' },
      { transform: 'scale(0.96, 1.05) translateY(-4px)' },
      { transform: 'scale(1, 1)' },
    ]);
  }

  function onPointerDown() {
    ensureAudio();
    wake();
    heldRef.current = false;
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => {
      heldRef.current = true;
      setFlash('laughing');
      say('hold', 2200);
    }, 550);
  }

  function onPointerUp() {
    window.clearTimeout(holdTimer.current);
    if (heldRef.current) {
      heldRef.current = false;
      flashMood('happy', 1200);
      return;
    }
    poke();
  }

  function onPointerLeave() {
    setHover(false);
    window.clearTimeout(holdTimer.current);
    if (heldRef.current) {
      heldRef.current = false;
      flashMood('happy', 900);
    }
  }

  const restingMood: FaceMood = sleeping
    ? 'sleepy'
    : hover
      ? HEATED.has(mood)
        ? 'smug'
        : 'happy'
      : mood;
  const face = flash ?? restingMood;
  const { quirk } = useFaceQuirks(!flash && !hover && !sleeping, undefined, {
    firstMs: [4000, 7000],
  });
  useQuirkSounds(quirk, () => ctxRef.current);

  return (
    <div ref={wrapRef} className={cn('relative', className)}>
      {line ? (
        <span
          key={lineKey}
          role="status"
          className="animate-fade-up pointer-events-none absolute -top-2 left-1/2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-2xl bg-white px-3 py-1.5 text-xs font-bold text-ink-900 shadow-lg"
        >
          {t(line)}
          <span
            aria-hidden
            className="absolute -bottom-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 bg-white"
          />
        </span>
      ) : null}
      <div
        ref={faceRef}
        role="button"
        tabIndex={0}
        aria-label={t('label')}
        onPointerEnter={() => {
          setHover(true);
          if (!line) say('hover', 1400);
        }}
        onPointerLeave={onPointerLeave}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            ensureAudio();
            poke();
          }
        }}
        className="cursor-pointer touch-manipulation select-none outline-none [-webkit-tap-highlight-color:transparent] focus-visible:rounded-[3rem] focus-visible:ring-4 focus-visible:ring-white/50"
        style={{ transformOrigin: '50% 95%', WebkitTouchCallout: 'none' }}
      >
        <UstozFace
          mood={face}
          quirk={quirk}
          look={face === 'sleepy' ? undefined : look}
          size={size}
          className="h-full w-full"
        />
      </div>
    </div>
  );
}
