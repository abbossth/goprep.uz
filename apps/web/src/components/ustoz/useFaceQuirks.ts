'use client';

import { useEffect, useRef, useState } from 'react';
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

/**
 * Plays an idle habit now and then (gum with a bubble that pops, or a burp) while `enabled`;
 * stops at once when it turns false, e.g. when Ustoz starts talking.
 */
export function useFaceQuirks(
  enabled: boolean,
  onBeat?: (quirk: FaceQuirk) => void,
  { firstMs = [9000, 15000], everyMs = [20000, 40000] } = {},
): FaceQuirk | null {
  const [quirk, setQuirk] = useState<FaceQuirk | null>(null);
  const enabledRef = useRef(enabled);
  const onBeatRef = useRef(onBeat);
  const stepTimer = useRef<number | undefined>(undefined);
  onBeatRef.current = onBeat;

  useEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) {
      window.clearTimeout(stepTimer.current);
      setQuirk(null);
    }
  }, [enabled]);

  useEffect(() => {
    let wait: number | undefined;
    const between = ([a, b]: number[]) => a! + Math.random() * (b! - a!);

    const play = (steps: Step[], index: number, done: () => void) => {
      const step = steps[index];
      if (!step || !enabledRef.current) {
        setQuirk(null);
        done();
        return;
      }
      setQuirk(step.quirk);
      if (step.quirk === 'pop' || step.quirk === 'burp') onBeatRef.current?.(step.quirk);
      stepTimer.current = window.setTimeout(() => play(steps, index + 1, done), step.ms);
    };

    const schedule = (ms: number) => {
      wait = window.setTimeout(() => {
        // Busy (talking, listening, upset)? Try again shortly instead of skipping the habit.
        if (!enabledRef.current) return schedule(3000);
        play(Math.random() < 0.7 ? GUM : BURP, 0, () => schedule(between(everyMs)));
      }, ms);
    };
    schedule(between(firstMs));
    return () => {
      window.clearTimeout(wait);
      window.clearTimeout(stepTimer.current);
    };
    // The ranges are constants for a mounted face.
  }, []);

  return quirk;
}
