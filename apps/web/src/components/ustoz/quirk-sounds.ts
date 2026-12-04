'use client';

import { useEffect, useRef } from 'react';
import type { FaceQuirk } from '@/components/brand/UstozFace';

/**
 * Small synthesized sounds for Ustoz's habits (gum chewing, bubble puffs, the pop, a burp)
 * and for pokes. Made with Web Audio on the fly: no files to download, nothing to license.
 * Each call schedules its own short node graph that cleans itself up when it ends.
 */
export type QuirkSound = 'chew' | 'puff' | 'pop' | 'slurp' | 'burp' | 'boing' | 'scribble';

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

/** A wet chew: a low squelch of gum between teeth, sometimes with a lip smack. */
function chew(ctx: AudioContext, out: AudioNode, at: number) {
  const squelch = noise(ctx, 0.14);
  const low = ctx.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = 1100 + Math.random() * 400;
  const body = ctx.createBiquadFilter();
  body.type = 'peaking';
  body.frequency.value = 380 + Math.random() * 120;
  body.gain.value = 12;
  const g = ctx.createGain();
  const peak = 0.22 + Math.random() * 0.1;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.018);
  g.gain.exponentialRampToValueAtTime(peak * 0.35, at + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.13);
  squelch.connect(low).connect(body).connect(g).connect(out);
  squelch.start(at);
  squelch.stop(at + 0.14);
  if (Math.random() < 0.45) {
    // Lips parting: a short bright smack.
    const smack = noise(ctx, 0.02);
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 2600 + Math.random() * 800;
    hp.Q.value = 1.2;
    const sg = ctx.createGain();
    const t = at + 0.06 + Math.random() * 0.04;
    sg.gain.setValueAtTime(0.18, t);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);
    smack.connect(hp).connect(sg).connect(out);
    smack.start(t);
    smack.stop(t + 0.02);
  }
}

/** Blowing into the bubble: "pfff" through pursed lips while the gum stretches. */
function puff(ctx: AudioContext, out: AudioNode, at: number) {
  const length = 0.7;
  const air = noise(ctx, length);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 0.9;
  band.frequency.setValueAtTime(900, at);
  band.frequency.linearRampToValueAtTime(1500, at + length);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2400;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.16, at + 0.08);
  gain.gain.setValueAtTime(0.14, at + length * 0.75);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  air.connect(band).connect(lp).connect(gain).connect(out);
  air.start(at);
  air.stop(at + length);
  // The thin rubbery squeak of the stretching gum.
  const squeak = ctx.createOscillator();
  squeak.type = 'sine';
  squeak.frequency.setValueAtTime(240, at + 0.1);
  squeak.frequency.exponentialRampToValueAtTime(420, at + length);
  const vib = ctx.createOscillator();
  vib.frequency.value = 9;
  const vibDepth = ctx.createGain();
  vibDepth.gain.value = 12;
  vib.connect(vibDepth).connect(squeak.frequency);
  const sg = ctx.createGain();
  sg.gain.setValueAtTime(0.0001, at + 0.1);
  sg.gain.exponentialRampToValueAtTime(0.035, at + 0.3);
  sg.gain.exponentialRampToValueAtTime(0.0001, at + length);
  squeak.connect(sg).connect(out);
  for (const node of [squeak, vib]) {
    node.start(at + 0.1);
    node.stop(at + length);
  }
}

/** The bubble bursting: a sharp, dry "pak!" with a little rubbery flap after it. */
function pop(ctx: AudioContext, out: AudioNode, at: number) {
  const crack = noise(ctx, 0.03);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1900;
  band.Q.value = 0.9;
  const cg = ctx.createGain();
  cg.gain.setValueAtTime(0.9, at);
  cg.gain.exponentialRampToValueAtTime(0.0001, at + 0.022);
  crack.connect(band).connect(cg).connect(out);
  crack.start(at);
  crack.stop(at + 0.03);

  const thump = ctx.createOscillator();
  thump.type = 'sine';
  thump.frequency.setValueAtTime(220, at);
  thump.frequency.exponentialRampToValueAtTime(90, at + 0.05);
  const tg = ctx.createGain();
  tg.gain.setValueAtTime(0.4, at);
  tg.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
  thump.connect(tg).connect(out);
  thump.start(at);
  thump.stop(at + 0.07);

  const flap = noise(ctx, 0.06);
  const fl = ctx.createBiquadFilter();
  fl.type = 'bandpass';
  fl.frequency.value = 500;
  fl.Q.value = 1.5;
  const fg = ctx.createGain();
  const t = at + 0.025;
  fg.gain.setValueAtTime(0.0001, t);
  fg.gain.exponentialRampToValueAtTime(0.2, t + 0.008);
  fg.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  flap.connect(fl).connect(fg).connect(out);
  flap.start(t);
  flap.stop(t + 0.06);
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

/** A pencil stroke on paper. */
function scribble(ctx: AudioContext, out: AudioNode, at: number) {
  const len = 0.12 + Math.random() * 0.1;
  const src = noise(ctx, len);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 3200 + Math.random() * 1200;
  band.Q.value = 1.1;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.07, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
  src.connect(band).connect(gain).connect(out);
  src.start(at);
  src.stop(at + len);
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
    else if (sound === 'scribble') scribble(ctx, out, at);
    else boing(ctx, out, at);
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
      // Chews follow the jaw but never on a perfect metronome.
      const next = () => {
        playQuirkSound(getRef.current(), 'chew');
        timers.push(window.setTimeout(next, 380 + Math.random() * 180));
      };
      next();
    } else if (quirk === 'bubble') {
      // Matches the three breaths of the bubble animation.
      later(0, 'puff');
      later(760, 'puff');
      later(1540, 'puff');
    } else if (quirk === 'pop') {
      playQuirkSound(ctx, 'pop');
    } else if (quirk === 'stuck') {
      later(1050, 'slurp');
    } else if (quirk === 'burp') {
      playQuirkSound(ctx, 'burp');
    } else if (quirk === 'note') {
      const stroke = () => {
        playQuirkSound(getRef.current(), 'scribble');
        timers.push(window.setTimeout(stroke, 140 + Math.random() * 160));
      };
      stroke();
    }
    return () => {
      for (const id of timers) {
        window.clearTimeout(id);
        window.clearInterval(id);
      }
    };
  }, [quirk]);
}
