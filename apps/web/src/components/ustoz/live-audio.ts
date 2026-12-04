'use client';

/**
 * Browser audio for the Ustoz voice room: microphone → 16 kHz PCM chunks for Gemini Live,
 * and gapless playback of the 24 kHz PCM it sends back, with live levels for the owl.
 *
 * Works on iOS/iPadOS Safari (and every iPhone browser, which all use WebKit):
 * - audio contexts are created and unlocked synchronously inside the tap (`primeVoiceAudio`),
 *   because WebKit only lets audio start during a user gesture;
 * - both contexts run at the device rate; 24 kHz speech is played through 24 kHz buffers
 *   that the browser resamples (forcing a 24 kHz context distorts audio on iOS);
 * - the audio session is set to play-and-record so speech stays on the loud speaker while the
 *   mic is open and is not silenced by the ring/silent switch (iOS 17+);
 * - older WebKit without AudioWorklet falls back to a ScriptProcessor.
 */

const WORKLET_URL = '/audio/pcm-capture-worklet.js';
const OUTPUT_RATE = 24000;
const TARGET_RATE = 16000;

type AudioContextCtor = typeof AudioContext;

function audioContextCtor(): AudioContextCtor {
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  const ctor = w.AudioContext ?? w.webkitAudioContext;
  if (!ctor) throw new Error('Web Audio is not supported');
  return ctor;
}

interface AudioSessionLike {
  type: string;
}

function setAudioSessionType(type: 'play-and-record' | 'auto'): void {
  const session = (navigator as unknown as { audioSession?: AudioSessionLike }).audioSession;
  if (!session) return;
  try {
    session.type = type;
  } catch {
    // Not supported on this browser version.
  }
}

/** Plays one silent sample: the canonical way to unlock audio output on iOS during a tap. */
function unlock(ctx: AudioContext): void {
  try {
    const buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Best effort.
  }
  void ctx.resume().catch(() => undefined);
}

export function bytesToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x2000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToInt16(data: string): Int16Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
}

export function isVoiceSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown };
  return Boolean(
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    (w.AudioContext || w.webkitAudioContext) &&
    window.WebSocket,
  );
}

/** Everything the room needs, created synchronously inside the user's tap. */
export interface PrimedVoiceAudio {
  player: PcmPlayer;
  captureCtx: AudioContext;
  stream: Promise<MediaStream>;
  /** Releases anything the room never took over (e.g. it was closed while connecting). */
  dispose(): void;
}

/**
 * Call this directly in the click/tap handler that opens the voice room, before any await.
 */
export function primeVoiceAudio(): PrimedVoiceAudio {
  setAudioSessionType('play-and-record');
  const Ctor = audioContextCtor();
  const player = new PcmPlayer(new Ctor());
  unlock(player.context);
  const captureCtx = new Ctor();
  unlock(captureCtx);
  const stream = navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      // Safari/Chrome where supported: isolate the voice closest to the mic.
      voiceIsolation: true,
    } as MediaTrackConstraints,
  });
  // The room awaits it; this only stops an "unhandled rejection" if it is never awaited.
  stream.catch(() => undefined);

  let disposed = false;
  return {
    player,
    captureCtx,
    stream,
    dispose() {
      if (disposed) return;
      disposed = true;
      player.close();
      void captureCtx.close().catch(() => undefined);
      void stream
        .then((s) => s.getTracks().forEach((track) => track.stop()))
        .catch(() => undefined);
      setAudioSessionType('auto');
    },
  };
}

export interface MicCapture {
  stop(): void;
  setMuted(muted: boolean): void;
}

/** Box-filter downsampler for the ScriptProcessor fallback (same maths as the worklet). */
class Downsampler {
  private readonly ratio: number;
  private phase = 0;
  private acc = 0;
  private n = 0;
  private out = new Int16Array(1024);
  private idx = 0;

  constructor(inputRate: number) {
    this.ratio = inputRate / TARGET_RATE;
  }

  push(input: Float32Array, emit: (pcm: ArrayBuffer) => void): number {
    let sum = 0;
    for (let i = 0; i < input.length; i++) {
      const s = input[i]!;
      sum += s * s;
      this.acc += s;
      this.n++;
      this.phase += 1;
      if (this.phase >= this.ratio) {
        this.phase -= this.ratio;
        const v = Math.max(-1, Math.min(1, this.acc / this.n));
        this.out[this.idx++] = v < 0 ? v * 0x8000 : v * 0x7fff;
        this.acc = 0;
        this.n = 0;
        if (this.idx === this.out.length) {
          emit(this.out.buffer);
          this.out = new Int16Array(1024);
          this.idx = 0;
        }
      }
    }
    return Math.sqrt(sum / Math.max(1, input.length));
  }
}

/**
 * Lets through only the person close to the mic: it learns the room's background level and
 * opens for speech clearly above it (distant talk, TV and street noise stay below), keeps a
 * short pre-roll so the first syllable is not cut, and holds open briefly over pauses. While
 * closed it emits silence, so Gemini's turn detection still sees the student stop.
 */
export class NearSpeakerGate {
  private floor = 0.008;
  private openUntil = 0;
  private readonly preRoll: ArrayBuffer[] = [];

  constructor(
    private readonly minOpen = 0.022,
    private readonly ratio = 3.2,
    private readonly holdMs = 650,
  ) {}

  /** Returns the chunks to send now (pre-roll included when the gate opens). */
  process(pcm: ArrayBuffer, now = performance.now()): ArrayBuffer[] {
    const samples = new Int16Array(pcm);
    let sum = 0;
    for (const v of samples) sum += (v / 0x8000) ** 2;
    const rms = Math.sqrt(sum / Math.max(1, samples.length));
    const threshold = Math.max(this.minOpen, this.floor * this.ratio);
    const wasOpen = now < this.openUntil;

    if (rms >= threshold) {
      this.openUntil = now + this.holdMs;
      const out = wasOpen ? [pcm] : [...this.preRoll, pcm];
      this.preRoll.length = 0;
      return out;
    }
    if (wasOpen) return [pcm];

    // Closed: learn the background slowly (only from quiet-ish audio) and send silence.
    if (rms < threshold) this.floor += (Math.min(rms, 0.05) - this.floor) * 0.02;
    this.preRoll.push(pcm);
    if (this.preRoll.length > 3) this.preRoll.shift();
    return [new ArrayBuffer(pcm.byteLength)];
  }
}

/** Wires the primed microphone stream to 16 kHz PCM chunks and an RMS level (0–1). */
export async function startMicCapture(
  ctx: AudioContext,
  stream: MediaStream,
  onChunk: (pcm: ArrayBuffer) => void,
  onLevel: (level: number) => void,
): Promise<MicCapture> {
  if (ctx.state !== 'running') await ctx.resume().catch(() => undefined);
  const source = ctx.createMediaStreamSource(stream);
  // A muted sink keeps the graph pulling audio without echoing the mic to the speakers.
  const sink = ctx.createGain();
  sink.gain.value = 0;
  sink.connect(ctx.destination);
  let muted = false;
  let disconnect: () => void;

  if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
    await ctx.audioWorklet.addModule(WORKLET_URL);
    const node = new AudioWorkletNode(ctx, 'pcm-capture');
    node.port.onmessage = (event: MessageEvent<{ pcm?: ArrayBuffer; level?: number }>) => {
      if (event.data.level !== undefined) onLevel(muted ? 0 : event.data.level);
      if (event.data.pcm && !muted) onChunk(event.data.pcm);
    };
    source.connect(node);
    node.connect(sink);
    disconnect = () => {
      node.port.onmessage = null;
      node.disconnect();
    };
  } else {
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    const downsampler = new Downsampler(ctx.sampleRate);
    processor.onaudioprocess = (event) => {
      const level = downsampler.push(event.inputBuffer.getChannelData(0), (pcm) => {
        if (!muted) onChunk(pcm);
      });
      onLevel(muted ? 0 : level);
    };
    source.connect(processor);
    processor.connect(sink);
    disconnect = () => {
      processor.onaudioprocess = null;
      processor.disconnect();
    };
  }

  return {
    setMuted(next) {
      muted = next;
      for (const track of stream.getAudioTracks()) track.enabled = !next;
    },
    stop() {
      disconnect();
      source.disconnect();
      sink.disconnect();
      for (const track of stream.getTracks()) track.stop();
      void ctx.close().catch(() => undefined);
    },
  };
}

/** Gapless player for Gemini's 24 kHz PCM16 chunks; `interrupt()` drops queued speech at once. */
export class PcmPlayer {
  private readonly ctx: AudioContext;
  private readonly analyser: AnalyserNode;
  private readonly gain: GainNode;
  private readonly sources = new Set<AudioBufferSourceNode>();
  private readonly levelData: Uint8Array<ArrayBuffer>;
  private readonly freqData: Uint8Array<ArrayBuffer>;
  private nextTime = 0;
  private closed = false;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.gain = this.ctx.createGain();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.5;
    this.levelData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
    this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    this.gain.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
  }

  get context(): AudioContext {
    return this.ctx;
  }

  /** True when the browser is actually letting audio out (iOS can suspend or interrupt it). */
  get running(): boolean {
    return this.ctx.state === 'running';
  }

  async resume(): Promise<void> {
    if (this.ctx.state !== 'running') await this.ctx.resume().catch(() => undefined);
  }

  enqueue(base64Pcm: string): void {
    if (this.closed) return;
    const pcm = base64ToInt16(base64Pcm);
    if (pcm.length === 0) return;
    // A 24 kHz buffer in a device-rate context: the browser resamples it cleanly.
    const buffer = this.ctx.createBuffer(1, pcm.length, OUTPUT_RATE);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i]! / 0x8000;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.gain);
    const startAt = Math.max(this.ctx.currentTime + 0.04, this.nextTime);
    source.start(startAt);
    this.nextTime = startAt + buffer.duration;
    this.sources.add(source);
    source.onended = () => this.sources.delete(source);
  }

  interrupt(): void {
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        // already stopped
      }
    }
    this.sources.clear();
    this.nextTime = 0;
  }

  /** Delays the start of the next reply by `ms` (Ustoz finishes what he is doing first). */
  holdStart(ms: number): void {
    if (this.closed || this.isPlaying || ms <= 0) return;
    this.nextTime = this.ctx.currentTime + ms / 1000;
  }

  get isPlaying(): boolean {
    return this.nextTime > this.ctx.currentTime;
  }

  /** Current output loudness, 0–1, for the owl's beak. */
  level(): number {
    if (!this.isPlaying) return 0;
    this.analyser.getByteTimeDomainData(this.levelData);
    let sum = 0;
    for (const value of this.levelData) {
      const centred = (value - 128) / 128;
      sum += centred * centred;
    }
    return Math.min(1, Math.sqrt(sum / this.levelData.length) * 4);
  }

  /**
   * A rough vowel colour of the voice for lip shapes: the share of energy in the upper
   * formant band (i/e sound "wide", high) versus the low band (o/u sound "round", low).
   */
  brightness(): number {
    if (!this.isPlaying) return 0.3;
    this.analyser.getByteFrequencyData(this.freqData);
    const binHz = this.ctx.sampleRate / this.analyser.fftSize;
    const band = (from: number, to: number) => {
      let sum = 0;
      let n = 0;
      for (
        let i = Math.floor(from / binHz);
        i <= Math.min(this.freqData.length - 1, to / binHz);
        i++
      ) {
        sum += this.freqData[i]!;
        n++;
      }
      return n ? sum / n : 0;
    };
    const low = band(250, 900);
    const high = band(1800, 3600);
    return high / (low + high + 1);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.interrupt();
    void this.ctx.close().catch(() => undefined);
    setAudioSessionType('auto');
  }
}
