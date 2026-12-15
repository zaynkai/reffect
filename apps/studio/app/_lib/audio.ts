import type { AudioSegment, Id } from '@reffect/engine';

/** Decoding a whole file's sound into memory is fine for ordinary clips; past this size we leave the sound out. */
const MAX_DECODE_BYTES = 400 * 1024 * 1024;
export const PEAKS_PER_SECOND = 100;

let shared: AudioContext | null = null;
/** One AudioContext for the whole studio (browsers cap how many may exist). */
export const audioContext = (): AudioContext => (shared ??= new AudioContext());

export type Decoded = { buffer: AudioBuffer; reason?: undefined } | { buffer: null; reason: 'none' | 'too-large' };

/** Reads the sound out of any audio or video file. `none` means the file has no sound track, or the browser cannot read it. */
export async function decodeAudio(file: File): Promise<Decoded> {
  if (file.size > MAX_DECODE_BYTES) return { buffer: null, reason: 'too-large' };
  try {
    // decodeAudioData consumes the bytes it is given, so it gets its own copy.
    return { buffer: await audioContext().decodeAudioData(await file.arrayBuffer()) };
  } catch {
    return { buffer: null, reason: 'none' };
  }
}

/** The loudest sample in each 10 ms of sound, across all channels: enough to draw a waveform at any zoom. */
export function computePeaks(buffer: AudioBuffer): Float32Array {
  const n = Math.max(1, Math.ceil(buffer.duration * PEAKS_PER_SECOND));
  const out = new Float32Array(n);
  const per = buffer.sampleRate / PEAKS_PER_SECOND;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < n; i++) {
      const from = Math.floor(i * per);
      const to = Math.min(data.length, Math.floor((i + 1) * per));
      let peak = out[i]!;
      for (let k = from; k < to; k++) { const v = Math.abs(data[k]!); if (v > peak) peak = v; }
      out[i] = peak;
    }
  }
  return out;
}

/**
 * Puts every segment onto an audio graph, starting `when0` seconds from now, from timeline position `fromUs`.
 * The live player and the exporter share this, so what you hear is what you export.
 */
export function scheduleSegments(
  ctx: BaseAudioContext,
  dest: AudioNode,
  segments: AudioSegment[],
  buffers: Record<Id, AudioBuffer>,
  fromUs: number,
  when0: number,
): AudioBufferSourceNode[] {
  const nodes: AudioBufferSourceNode[] = [];
  for (const seg of segments) {
    const buffer = buffers[seg.mediaId];
    const segEnd = seg.start + seg.duration;
    if (!buffer || segEnd <= fromUs) continue;
    const from = Math.max(seg.start, fromUs);
    const skip = from - seg.start; // microseconds of the clip already gone
    const len = segEnd - from;
    const offset = (seg.sourceStart + skip * seg.speed) / 1e6;
    if (offset >= buffer.duration) continue;

    const when = when0 + (from - fromUs) / 1e6;
    const end = when + len / 1e6;
    const g = seg.gain;
    const multiplier = (at: number) => Math.min(1, seg.fadeIn > 0 ? at / seg.fadeIn : 1, seg.fadeOut > 0 ? (seg.duration - at) / seg.fadeOut : 1);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(g * Math.max(0, multiplier(skip)), when);
    if (seg.fadeIn > skip) gain.gain.linearRampToValueAtTime(g, when + (seg.fadeIn - skip) / 1e6);
    if (seg.fadeOut > 0) {
      const fadeStart = seg.duration - seg.fadeOut; // in the clip's own time
      if (fadeStart >= skip) gain.gain.setValueAtTime(g, when + (fadeStart - skip) / 1e6);
      gain.gain.linearRampToValueAtTime(0, end);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = seg.speed;
    src.connect(gain).connect(dest);
    src.start(when, offset, (len / 1e6) * seg.speed); // the length is in sound, so speed scales it
    nodes.push(src);
  }
  return nodes;
}

class LivePlayer {
  private nodes: AudioBufferSourceNode[] = [];
  private master: GainNode | null = null;
  private level = 1;

  private out(): GainNode {
    const ctx = audioContext();
    if (!this.master) {
      this.master = ctx.createGain();
      this.master.connect(ctx.destination);
    }
    this.master.gain.value = this.level;
    return this.master;
  }

  start(segments: AudioSegment[], buffers: Record<Id, AudioBuffer>, fromUs: number): void {
    this.stop();
    const ctx = audioContext();
    void ctx.resume(); // allowed: starting playback is always a click or a key press
    this.nodes = scheduleSegments(ctx, this.out(), segments, buffers, fromUs, ctx.currentTime + 0.03);
  }

  stop(): void {
    for (const n of this.nodes) { try { n.stop(); } catch { /* it had not started */ } n.disconnect(); }
    this.nodes = [];
  }

  setLevel(volume: number, muted: boolean): void {
    this.level = muted ? 0 : volume;
    if (this.master) this.master.gain.value = this.level;
  }
}
export const player = new LivePlayer();

/** All of the project's sound, mixed down to stereo, as fast as the browser can render it. */
export async function mixdown(segments: AudioSegment[], buffers: Record<Id, AudioBuffer>, durationUs: number, sampleRate = 48000): Promise<AudioBuffer> {
  const off = new OfflineAudioContext(2, Math.max(1, Math.ceil((durationUs / 1e6) * sampleRate)), sampleRate);
  scheduleSegments(off, off.destination, segments, buffers, 0, 0);
  return off.startRendering();
}
