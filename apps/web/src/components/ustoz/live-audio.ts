'use client';

/**
 * Browser audio for the Ustoz voice room: microphone → 16 kHz PCM chunks for Gemini Live,
 * and gapless playback of the 24 kHz PCM it sends back, with live levels for the owl.
 */

const CAPTURE_WORKLET = `
class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.phase = 0;
    this.acc = 0;
    this.n = 0;
    this.size = 1024;
    this.out = new Int16Array(this.size);
    this.idx = 0;
    this.levelSum = 0;
    this.levelCount = 0;
  }
  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (!input) return true;
    for (let i = 0; i < input.length; i++) {
      const s = input[i];
      this.levelSum += s * s;
      this.acc += s;
      this.n++;
      this.phase += 1;
      if (this.phase >= this.ratio) {
        this.phase -= this.ratio;
        const v = Math.max(-1, Math.min(1, this.acc / this.n));
        this.out[this.idx++] = v < 0 ? v * 0x8000 : v * 0x7fff;
        this.acc = 0;
        this.n = 0;
        if (this.idx === this.size) {
          this.port.postMessage({ pcm: this.out.buffer }, [this.out.buffer]);
          this.out = new Int16Array(this.size);
          this.idx = 0;
        }
      }
    }
    this.levelCount += input.length;
    if (this.levelCount >= 2048) {
      this.port.postMessage({ level: Math.sqrt(this.levelSum / this.levelCount) });
      this.levelSum = 0;
      this.levelCount = 0;
    }
    return true;
  }
}
registerProcessor('pcm-capture', PcmCapture);
`;

export function bytesToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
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

export interface MicCapture {
  stop(): void;
  setMuted(muted: boolean): void;
}

/** Starts the microphone. `onChunk` receives 16 kHz mono PCM16; `onLevel` an RMS level 0–1. */
export async function startMicCapture(
  onChunk: (pcm: ArrayBuffer) => void,
  onLevel: (level: number) => void,
): Promise<MicCapture> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  const ctx = new AudioContext();
  const url = URL.createObjectURL(new Blob([CAPTURE_WORKLET], { type: 'text/javascript' }));
  try {
    await ctx.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const source = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'pcm-capture');
  let muted = false;
  node.port.onmessage = (event: MessageEvent<{ pcm?: ArrayBuffer; level?: number }>) => {
    if (event.data.level !== undefined) onLevel(muted ? 0 : event.data.level);
    if (event.data.pcm && !muted) onChunk(event.data.pcm);
  };
  source.connect(node);
  // The worklet must be pulled by the graph; a muted gain keeps the mic out of the speakers.
  const sink = ctx.createGain();
  sink.gain.value = 0;
  node.connect(sink).connect(ctx.destination);
  if (ctx.state === 'suspended') await ctx.resume();

  return {
    setMuted(next) {
      muted = next;
      for (const track of stream.getAudioTracks()) track.enabled = !next;
    },
    stop() {
      node.port.onmessage = null;
      source.disconnect();
      node.disconnect();
      for (const track of stream.getTracks()) track.stop();
      void ctx.close();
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
  private nextTime = 0;

  constructor(sampleRate = 24000) {
    this.ctx = new AudioContext({ sampleRate });
    this.gain = this.ctx.createGain();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.levelData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
    this.gain.connect(this.analyser).connect(this.ctx.destination);
  }

  async resume(): Promise<void> {
    if (this.ctx.state === 'suspended') await this.ctx.resume();
  }

  enqueue(base64Pcm: string): void {
    const pcm = base64ToInt16(base64Pcm);
    if (pcm.length === 0) return;
    const buffer = this.ctx.createBuffer(1, pcm.length, this.ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i]! / 0x8000;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.gain);
    const startAt = Math.max(this.ctx.currentTime + 0.03, this.nextTime);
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

  close(): void {
    this.interrupt();
    void this.ctx.close();
  }
}
