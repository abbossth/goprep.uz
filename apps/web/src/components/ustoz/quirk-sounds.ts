'use client';

import { useEffect, useRef } from 'react';
import type { FaceQuirk } from '@/components/brand/UstozFace';

/**
 * Small synthesized sounds for Ustoz's habits (gum chewing, bubble puffs, the pop, a burp)
 * and for pokes. Made with Web Audio on the fly: no files to download, nothing to license.
 * Each call schedules its own short node graph that cleans itself up when it ends.
 */
export type QuirkSound =
  | 'chew'
  | 'puff'
  | 'pop'
  | 'slurp'
  | 'burp'
  | 'boing'
  | 'hmph'
  | 'grumble'
  | 'growl'
  | 'giggle'
  | 'hum';

function noiseBuffer(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const buffer = ctx.createBuffer(
    1,
    Math.max(1, Math.floor(ctx.sampleRate * seconds)),
    ctx.sampleRate,
  );
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function noise(ctx: AudioContext, seconds: number): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, seconds);
  return src;
}

/** Wet little chew: two soft, filtered clicks a moment apart. */
function chew(ctx: AudioContext, out: AudioNode, at: number) {
  for (const [offset, freq, vol] of [
    [0, 900 + Math.random() * 500, 0.11],
    [0.05 + Math.random() * 0.03, 1700 + Math.random() * 600, 0.06],
  ] as const) {
    const src = noise(ctx, 0.08);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = freq;
    band.Q.value = 1.4;
    const gain = ctx.createGain();
    const t = at + offset;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    src.connect(band).connect(gain).connect(out);
    src.start(t);
    src.stop(t + 0.09);
  }
}

/** A breath pushed into the bubble: soft airy "fff". */
function puff(ctx: AudioContext, out: AudioNode, at: number) {
  const src = noise(ctx, 0.45);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 0.7;
  band.frequency.setValueAtTime(2600, at);
  band.frequency.linearRampToValueAtTime(1500, at + 0.4);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.07, at + 0.12);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
  src.connect(band).connect(gain).connect(out);
  src.start(at);
  src.stop(at + 0.45);
}

/** The bubble bursting: a sharp snap over a short low thump. */
function pop(ctx: AudioContext, out: AudioNode, at: number) {
  const snap = noise(ctx, 0.05);
  const high = ctx.createBiquadFilter();
  high.type = 'highpass';
  high.frequency.value = 1200;
  const snapGain = ctx.createGain();
  snapGain.gain.setValueAtTime(0.55, at);
  snapGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.035);
  snap.connect(high).connect(snapGain).connect(out);
  snap.start(at);
  snap.stop(at + 0.05);

  const thump = ctx.createOscillator();
  thump.type = 'sine';
  thump.frequency.setValueAtTime(260, at);
  thump.frequency.exponentialRampToValueAtTime(70, at + 0.09);
  const thumpGain = ctx.createGain();
  thumpGain.gain.setValueAtTime(0.35, at);
  thumpGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.1);
  thump.connect(thumpGain).connect(out);
  thump.start(at);
  thump.stop(at + 0.11);
}

/** Sucking the gum back in. */
function slurp(ctx: AudioContext, out: AudioNode, at: number) {
  const src = noise(ctx, 0.3);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 4;
  band.frequency.setValueAtTime(700, at);
  band.frequency.exponentialRampToValueAtTime(2600, at + 0.25);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.12, at + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.28);
  src.connect(band).connect(gain).connect(out);
  src.start(at);
  src.stop(at + 0.3);
}

/** A cartoon burp: a low, wobbling, throaty buzz through two vowel formants. */
function burp(ctx: AudioContext, out: AudioNode, at: number) {
  const length = 0.55 + Math.random() * 0.25;
  const voice = ctx.createOscillator();
  voice.type = 'sawtooth';
  const base = 70 + Math.random() * 25;
  voice.frequency.setValueAtTime(base * 1.3, at);
  voice.frequency.exponentialRampToValueAtTime(base, at + 0.12);
  voice.frequency.linearRampToValueAtTime(base * 0.8, at + length);
  // Throat rattle.
  const wobble = ctx.createOscillator();
  wobble.frequency.value = 16 + Math.random() * 8;
  const wobbleDepth = ctx.createGain();
  wobbleDepth.gain.value = base * 0.18;
  wobble.connect(wobbleDepth).connect(voice.frequency);

  const mix = ctx.createGain();
  mix.gain.value = 1;
  for (const [freq, q, vol] of [
    [480, 6, 0.9],
    [1050, 8, 0.45],
  ] as const) {
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.value = freq;
    formant.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = vol;
    voice.connect(formant).connect(g).connect(mix);
  }
  const rasp = noise(ctx, length);
  const raspBand = ctx.createBiquadFilter();
  raspBand.type = 'bandpass';
  raspBand.frequency.value = 600;
  raspBand.Q.value = 2;
  const raspGain = ctx.createGain();
  raspGain.gain.value = 0.25;
  rasp.connect(raspBand).connect(raspGain).connect(mix);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(0.5, at + 0.04);
  env.gain.setValueAtTime(0.45, at + length * 0.6);
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  mix.connect(env).connect(out);

  for (const node of [voice, wobble, rasp]) {
    node.start(at);
    node.stop(at + length + 0.02);
  }
}

/**
 * A tiny synthesized "voice": a buzzing source shaped by vowel formants, with an optional
 * throat rattle. Used for Ustoz's grunts, grumbles, hums and giggles.
 */
function voiced(
  ctx: AudioContext,
  out: AudioNode,
  at: number,
  o: {
    f0: [number, number, number?];
    length: number;
    formants: Array<[number, number, number]>;
    gain: number;
    rattle?: number;
    breath?: number;
    attack?: number;
  },
) {
  const src = ctx.createOscillator();
  src.type = 'sawtooth';
  const [from, peak, to = peak] = o.f0;
  src.frequency.setValueAtTime(from, at);
  src.frequency.linearRampToValueAtTime(peak, at + o.length * 0.35);
  src.frequency.linearRampToValueAtTime(to, at + o.length);
  const mix = ctx.createGain();
  for (const [freq, q, vol] of o.formants) {
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(mix);
  }
  const env = ctx.createGain();
  const attack = o.attack ?? 0.03;
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(o.gain, at + attack);
  env.gain.setValueAtTime(o.gain * 0.85, at + o.length * 0.7);
  env.gain.exponentialRampToValueAtTime(0.0001, at + o.length);
  let tail: AudioNode = mix;
  const nodes: Array<AudioScheduledSourceNode> = [src];
  if (o.rattle) {
    // Amplitude rattle = a growl in the throat.
    const am = ctx.createGain();
    am.gain.value = 0.55;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = o.rattle;
    const depth = ctx.createGain();
    depth.gain.value = 0.45;
    lfo.connect(depth).connect(am.gain);
    mix.connect(am);
    tail = am;
    nodes.push(lfo);
  }
  const soft = ctx.createBiquadFilter();
  soft.type = 'lowpass';
  soft.frequency.value = 3200;
  tail.connect(soft).connect(env).connect(out);
  if (o.breath) {
    const air = noise(ctx, o.length);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1400;
    band.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.value = o.breath;
    air.connect(band).connect(g).connect(env);
    nodes.push(air);
  }
  for (const node of nodes) {
    node.start(at);
    node.stop(at + o.length + 0.02);
  }
}

/** A rubbery squeeze-toy "boing" for the first poke. */
function boing(ctx: AudioContext, out: AudioNode, at: number) {
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(190, at);
  osc.frequency.exponentialRampToValueAtTime(430, at + 0.07);
  osc.frequency.exponentialRampToValueAtTime(260, at + 0.32);
  const vib = ctx.createOscillator();
  vib.frequency.value = 13;
  const vibDepth = ctx.createGain();
  vibDepth.gain.setValueAtTime(40, at);
  vibDepth.gain.exponentialRampToValueAtTime(2, at + 0.32);
  vib.connect(vibDepth).connect(osc.frequency);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1600;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.22, at + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.34);
  osc.connect(lp).connect(gain).connect(out);
  for (const node of [osc, vib]) {
    node.start(at);
    node.stop(at + 0.36);
  }
  // The soft squish of a finger pressing a cheek.
  const squish = noise(ctx, 0.06);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 700;
  band.Q.value = 2;
  const sg = ctx.createGain();
  sg.gain.setValueAtTime(0.12, at);
  sg.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  squish.connect(band).connect(sg).connect(out);
  squish.start(at);
  squish.stop(at + 0.06);
}

/** A short nasal "hmph!" of annoyance. */
function hmph(ctx: AudioContext, out: AudioNode, at: number) {
  voiced(ctx, out, at, {
    f0: [150, 175, 120],
    length: 0.26,
    formants: [
      [280, 5, 1],
      [1000, 6, 0.35],
      [2300, 8, 0.12],
    ],
    gain: 0.32,
    breath: 0.25,
    attack: 0.012,
  });
}

/** A grumbling "grrr", lower and longer when angrier. */
function grumble(ctx: AudioContext, out: AudioNode, at: number, big = false) {
  voiced(ctx, out, at, {
    f0: big ? [92, 80, 66] : [118, 104, 92],
    length: big ? 0.75 : 0.45,
    formants: [
      [520, 5, 1],
      [880, 6, 0.6],
      [2400, 8, 0.15],
    ],
    gain: big ? 0.36 : 0.28,
    rattle: big ? 24 : 30,
    breath: 0.15,
  });
  if (big) {
    // Steam whistling out of the ears.
    const hiss = noise(ctx, 0.7);
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(3500, at + 0.35);
    hp.frequency.linearRampToValueAtTime(5200, at + 1.05);
    hp.Q.value = 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at + 0.35);
    g.gain.exponentialRampToValueAtTime(0.06, at + 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 1.05);
    hiss.connect(hp).connect(g).connect(out);
    hiss.start(at + 0.35);
    hiss.stop(at + 1.06);
  }
}

/** "He-he-he-he": quick giggling bursts on an "e" vowel, rising. */
function giggle(ctx: AudioContext, out: AudioNode, at: number) {
  const bursts = 5;
  for (let i = 0; i < bursts; i++) {
    const t = at + i * 0.12;
    const f = 230 + i * 14 + Math.random() * 10;
    voiced(ctx, out, t, {
      f0: [f * 1.08, f, f * 0.92],
      length: 0.085,
      formants: [
        [430, 6, 1],
        [2000, 8, 0.5],
        [2800, 9, 0.2],
      ],
      gain: 0.22,
      breath: 0.6,
      attack: 0.01,
    });
  }
}

/** A content, closed-mouth "mmm". */
function hum(ctx: AudioContext, out: AudioNode, at: number) {
  voiced(ctx, out, at, {
    f0: [150, 175, 140],
    length: 0.7,
    formants: [
      [250, 6, 1],
      [2200, 10, 0.08],
    ],
    gain: 0.28,
    attack: 0.08,
  });
}

/** The reaction sound for the n-th poke in a row. */
export function pokeSound(count: number): QuirkSound {
  return count >= 5 ? 'growl' : count >= 3 ? 'grumble' : count === 2 ? 'hmph' : 'boing';
}

/** Plays one sound now (or `delay` seconds from now) on the given context. */
export function playQuirkSound(
  ctx: AudioContext | null | undefined,
  sound: QuirkSound,
  { delay = 0 }: { delay?: number } = {},
): void {
  if (!ctx || ctx.state === 'closed') return;
  if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
  const at = ctx.currentTime + 0.01 + delay;
  const out = ctx.destination;
  try {
    if (sound === 'chew') chew(ctx, out, at);
    else if (sound === 'puff') puff(ctx, out, at);
    else if (sound === 'pop') pop(ctx, out, at);
    else if (sound === 'slurp') slurp(ctx, out, at);
    else if (sound === 'burp') burp(ctx, out, at);
    else if (sound === 'boing') boing(ctx, out, at);
    else if (sound === 'hmph') hmph(ctx, out, at);
    else if (sound === 'grumble') grumble(ctx, out, at);
    else if (sound === 'growl') grumble(ctx, out, at, true);
    else if (sound === 'giggle') giggle(ctx, out, at);
    else hum(ctx, out, at);
  } catch {
    // A closed or broken context just stays silent.
  }
}

/**
 * Plays the sound for each idle habit step: a chew every jaw cycle, three breaths into the
 * bubble, the pop, the slurp when the stuck gum goes back in, and the burp.
 * `getContext` returns the audio context to use, or null to stay silent.
 */
export function useQuirkSounds(
  quirk: FaceQuirk | null,
  getContext: () => AudioContext | null | undefined,
): void {
  const getRef = useRef(getContext);
  getRef.current = getContext;
  useEffect(() => {
    if (!quirk) return;
    const ctx = getRef.current();
    if (!ctx) return;
    const timers: number[] = [];
    const later = (ms: number, sound: QuirkSound) =>
      timers.push(window.setTimeout(() => playQuirkSound(getRef.current(), sound), ms));
    if (quirk === 'chew') {
      playQuirkSound(ctx, 'chew');
      timers.push(window.setInterval(() => playQuirkSound(getRef.current(), 'chew'), 840));
    } else if (quirk === 'bubble') {
      later(0, 'puff');
      later(950, 'puff');
      later(1900, 'puff');
    } else if (quirk === 'pop') {
      playQuirkSound(ctx, 'pop');
    } else if (quirk === 'stuck') {
      later(1050, 'slurp');
    } else if (quirk === 'burp') {
      playQuirkSound(ctx, 'burp');
    }
    return () => {
      for (const id of timers) {
        window.clearTimeout(id);
        window.clearInterval(id);
      }
    };
  }, [quirk]);
}
