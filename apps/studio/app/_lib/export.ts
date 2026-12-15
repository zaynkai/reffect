import { planAudio, planFrame, projectDuration, type Id, type Project } from '@reffect/engine';
import type { VideoSource } from '@reffect/engine/host';
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { mixdown } from './audio';
import { renderPlan } from './render';

export interface ExportOptions {
  project: Project;
  sources: Record<Id, VideoSource>;
  /** Decoded sound by media. */
  audio: Record<Id, AudioBuffer>;
  /** 1 is the project's own size; 0.5 is half of each side. */
  scale: number;
  onProgress(done: number, total: number): void;
  signal: AbortSignal;
}

export type ExportFailure = 'unsupported' | 'empty';

export class ExportError extends Error {
  constructor(readonly reason: ExportFailure) { super(reason); }
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2); // video encoders want even sides

/** True where this browser can encode video at all. */
export const canExport = () => typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';

/** Renders every frame of the project with the same renderer the preview uses, encodes it, and returns an MP4. */
export async function exportProject({ project, sources, audio, scale, onProgress, signal }: ExportOptions): Promise<Blob> {
  const duration = projectDuration(project);
  if (duration <= 0) throw new ExportError('empty');
  if (!canExport()) throw new ExportError('unsupported');

  const { fps } = project.settings;
  const width = even(project.settings.width * scale);
  const height = even(project.settings.height * scale);
  const total = Math.max(1, Math.ceil((duration / 1e6) * fps));
  const bitrate = Math.min(40_000_000, Math.max(2_000_000, Math.round(width * height * fps * 0.1)));

  // H.264 first (plays everywhere); VP9 where it is the only thing the browser can encode.
  const candidates = [
    { muxer: 'avc' as const, codec: 'avc1.640034' },
    { muxer: 'avc' as const, codec: 'avc1.4d0034' },
    { muxer: 'vp9' as const, codec: 'vp09.00.51.08' },
  ];
  let chosen: (typeof candidates)[number] | null = null;
  for (const c of candidates) {
    const support = await VideoEncoder.isConfigSupported({ codec: c.codec, width, height, bitrate, framerate: fps });
    if (support.supported) { chosen = c; break; }
  }
  if (!chosen) throw new ExportError('unsupported');

  // Sound: AAC where the browser can encode it (plays everywhere), Opus otherwise, nothing if neither.
  const segments = planAudio(project);
  const SAMPLE_RATE = 48000;
  let audioCodec: { mux: 'aac' | 'opus'; enc: string } | null = null;
  if (segments.length && typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined') {
    for (const c of [{ mux: 'aac' as const, enc: 'mp4a.40.2' }, { mux: 'opus' as const, enc: 'opus' }]) {
      const ok = await AudioEncoder.isConfigSupported({ codec: c.enc, sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 192_000 });
      if (ok.supported) { audioCodec = c; break; }
    }
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: chosen.muxer, width, height, frameRate: fps },
    ...(audioCodec ? { audio: { codec: audioCodec.mux, numberOfChannels: 2, sampleRate: SAMPLE_RATE } } : {}),
    fastStart: 'in-memory',
  });
  let failure: unknown = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { failure = e; },
  });
  encoder.configure({ codec: chosen.codec, width, height, bitrate, framerate: fps });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ExportError('unsupported');

  try {
    const frameUs = Math.round(1e6 / fps);
    for (let i = 0; i < total; i++) {
      if (signal.aborted) throw new DOMException('cancelled', 'AbortError');
      if (failure) throw failure;
      const t = Math.min(Math.round((i * 1e6) / fps), Math.max(0, duration - 1));
      await renderPlan(ctx, planFrame(project, t), sources, () => true);
      const frame = new VideoFrame(canvas, { timestamp: i * frameUs, duration: frameUs });
      encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 4)); // let the encoder catch up
      if (i % 3 === 0) { onProgress(i + 1, total); await new Promise((r) => setTimeout(r)); } // let the page breathe
    }
    await encoder.flush();
    if (failure) throw failure;

    if (audioCodec) {
      const mixed = await mixdown(segments, audio, duration, SAMPLE_RATE);
      const audioEncoder = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => { failure = e; } });
      try {
        audioEncoder.configure({ codec: audioCodec.enc, sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 192_000 });
        const left = mixed.getChannelData(0);
        const right = mixed.numberOfChannels > 1 ? mixed.getChannelData(1) : left;
        const block = 4800; // 100 ms
        for (let at = 0; at < mixed.length; at += block) {
          if (signal.aborted) throw new DOMException('cancelled', 'AbortError');
          const n = Math.min(block, mixed.length - at);
          const planar = new Float32Array(n * 2);
          planar.set(left.subarray(at, at + n), 0);
          planar.set(right.subarray(at, at + n), n);
          const data = new AudioData({ format: 'f32-planar', sampleRate: SAMPLE_RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((at / SAMPLE_RATE) * 1e6), data: planar });
          audioEncoder.encode(data);
          data.close();
          while (audioEncoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 4));
        }
        await audioEncoder.flush();
      } finally {
        if (audioEncoder.state !== 'closed') audioEncoder.close();
      }
      if (failure) throw failure;
    }
    muxer.finalize();
    onProgress(total, total);
    return new Blob([target.buffer], { type: 'video/mp4' });
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}
