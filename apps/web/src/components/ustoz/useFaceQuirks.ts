'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FaceQuirk } from '@/components/brand/UstozFace';

type Step = { quirk: FaceQuirk | null; ms: number };

// Chew, blow the bubble up in three breaths, pop, gum stuck on the face, suck it back, chew.
const GUM: Step[] = [
  { quirk: 'chew', ms: 2600 },
  { quirk: 'bubble', ms: 2700 },
  { quirk: 'pop', ms: 450 },
  { quirk: 'stuck', ms: 1500 },
  { quirk: 'chew', ms: 1300 },
];
const BURP: Step[] = [{ quirk: 'burp', ms: 950 }];
const YAWN: Step[] = [{ quirk: 'yawn', ms: 1900 }];
const NOTE: Step[] = [{ quirk: 'note', ms: 2600 }];

/** Which habits a character has, with weights. */
export type QuirkSet = 'calm' | 'rude' | 'examiner';
const SETS: Record<QuirkSet, Array<[Step[], number]>> = {
  calm: [
    [GUM, 0.7],
    [BURP, 0.15],
    [YAWN, 0.15],
  ],
  rude: [
    [GUM, 0.5],
    [BURP, 0.3],
    [YAWN, 0.2],
  ],
  examiner: [
    [NOTE, 0.85],
    [YAWN, 0.15],
  ],
};

/** How each habit comes to a natural end once it has to stop. */
function wrapUpSteps(step: Step | undefined, leftMs: number): Step[] {
  switch (step?.quirk) {
    case 'chew':
      return [{ quirk: 'chew', ms: Math.min(leftMs, 280) }];
    case 'bubble':
      // A half-blown bubble pops rather than vanishing.
      return [{ quirk: 'pop', ms: 450 }];
    case 'pop':
      return [{ quirk: 'pop', ms: leftMs }];
    case 'stuck':
      return [{ quirk: 'stuck', ms: Math.min(leftMs, 420) }];
    case 'burp':
    case 'yawn':
      return [{ quirk: step.quirk, ms: Math.min(leftMs, 900) }];
    case 'note':
      return [{ quirk: 'note', ms: Math.min(leftMs, 380) }];
    default:
      return [];
  }
}

/**
 * Plays idle habits now and then (gum with a bubble that pops, a burp, a yawn, taking notes)
 * while `enabled`. When it turns false, or when `wrapUp()` is called (Ustoz is about to
 * speak), the habit is finished naturally instead of being cut off: `wrapUp` returns how many
 * milliseconds that takes, so speech can wait for it.
 */
export function useFaceQuirks(
  enabled: boolean,
  onBeat?: (quirk: FaceQuirk) => void,
  {
    firstMs = [9000, 15000],
    everyMs = [20000, 40000],
    set = 'calm',
  }: { firstMs?: number[]; everyMs?: number[]; set?: QuirkSet } = {},
): { quirk: FaceQuirk | null; wrapUp: () => number } {
  const [quirk, setQuirk] = useState<FaceQuirk | null>(null);
  const enabledRef = useRef(enabled);
  const onBeatRef = useRef(onBeat);
  const setRef = useRef(set);
  const stepTimer = useRef<number | undefined>(undefined);
  const current = useRef<{
    steps: Step[];
    index: number;
    startedAt: number;
    done: () => void;
    ending: boolean;
  } | null>(null);
  onBeatRef.current = onBeat;
  setRef.current = set;

  const play = useCallback((steps: Step[], index: number, done: () => void, ending = false) => {
    const step = steps[index];
    if (!step) {
      current.current = null;
      setQuirk(null);
      done();
      return;
    }
    current.current = { steps, index, startedAt: Date.now(), done, ending };
    setQuirk(step.quirk);
    if (step.quirk === 'pop' || step.quirk === 'burp') onBeatRef.current?.(step.quirk);
    stepTimer.current = window.setTimeout(() => play(steps, index + 1, done, ending), step.ms);
  }, []);

  const wrapUp = useCallback((): number => {
    const now = current.current;
    if (!now) return 0;
    const step = now.steps[now.index];
    const left = Math.max(0, (step?.ms ?? 0) - (Date.now() - now.startedAt));
    // Already finishing: just report how long is left.
    if (now.ending) {
      return left + now.steps.slice(now.index + 1).reduce((sum, s) => sum + s.ms, 0);
    }
    const ending = wrapUpSteps(step, left);
    window.clearTimeout(stepTimer.current);
    play(ending, 0, now.done, true);
    return ending.reduce((sum, s) => sum + s.ms, 0);
  }, [play]);

  useEffect(() => {
    enabledRef.current = enabled;
    // Do not freeze mid-habit: finish it naturally.
    if (!enabled) wrapUp();
  }, [enabled, wrapUp]);

  useEffect(() => {
    let wait: number | undefined;
    const between = ([a, b]: number[]) => a! + Math.random() * (b! - a!);
    const pick = (): Step[] => {
      const options = SETS[setRef.current];
      let roll = Math.random();
      for (const [steps, weight] of options) {
        roll -= weight;
        if (roll <= 0) return steps;
      }
      return options[0]![0];
    };

    const schedule = (ms: number) => {
      wait = window.setTimeout(() => {
        // Busy? Try again shortly instead of skipping the habit.
        if (!enabledRef.current || current.current) return schedule(3000);
        play(pick(), 0, () => schedule(between(everyMs)));
      }, ms);
    };
    schedule(between(firstMs));
    return () => {
      window.clearTimeout(wait);
      window.clearTimeout(stepTimer.current);
    };
    // The ranges are constants for a mounted face.
  }, []);

  return { quirk, wrapUp };
}
