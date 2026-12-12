import type { Us } from '../core/time';
import { FrameCache, type Closable } from './frame-cache';
import { buildSeekIndex, planRun, presentationAt, type SeekIndex } from './seek';
import type { DemuxedSample } from './types';

export interface FrameLike extends Closable {
  readonly timestamp: number;
}

/** The decoder behind the provider. Implemented with WebCodecs in the browser, faked in tests. */
export interface DecoderPort<F extends FrameLike> {
  /**
   * Decodes `samples` (which start at a key frame) in order, flushes, and returns only the
   * frames for which keep(timestamp) is true. Every other frame must be closed immediately.
   */
  decode(samples: readonly DemuxedSample[], keep: (timestampUs: Us) => boolean): Promise<F[]>;
  dispose(): void;
}

export interface ProviderOptions {
  /** Frames kept (default 24). Raised automatically to at least prefetch + 2. */
  cacheSize?: number;
  /** Frames decoded ahead of the requested one in presentation order (default 8). */
  prefetch?: number;
}

export interface ProviderStats {
  requests: number;
  cacheHits: number;
  decodeRuns: number;
  samplesFed: number;
}

/**
 * Random access to a video's frames, for scrubbing and paused frames.
 * (Continuous playback and export use the sequential decode stream instead.)
 *
 * Ownership: the returned frame is BORROWED from the cache. Use it right away (draw it) and do
 * not close it; it stays valid until later requests evict it.
 */
export class FrameProvider<F extends FrameLike> {
  readonly index: SeekIndex;
  readonly stats: ProviderStats = { requests: 0, cacheHits: 0, decodeRuns: 0, samplesFed: 0 };
  private readonly cache: FrameCache<F>;
  private readonly prefetch: number;
  private queue: Promise<unknown> = Promise.resolve();
  private disposed = false;

  constructor(
    private readonly samples: readonly DemuxedSample[],
    private readonly port: DecoderPort<F>,
    options: ProviderOptions = {},
  ) {
    this.index = buildSeekIndex(samples);
    this.prefetch = Math.max(0, options.prefetch ?? 8);
    this.cache = new FrameCache<F>(Math.max(options.cacheSize ?? 24, this.prefetch + 2));
  }

  /** The frame shown at time t (clamped to the first and last frame). Requests run one at a time. */
  getFrame(t: Us): Promise<F> {
    const task = this.queue.then(() => this.fetch(t));
    this.queue = task.catch(() => undefined); // a failed request must not block later ones
    return task;
  }

  dispose(): void {
    this.disposed = true;
    this.cache.clear();
    this.port.dispose();
  }

  private async fetch(t: Us): Promise<F> {
    if (this.disposed) throw new Error('FrameProvider is disposed');
    this.stats.requests++;
    const pos = presentationAt(this.index, t);
    const cts = this.samples[this.index.order[pos]!]!.cts;

    const cached = this.cache.get(cts);
    if (cached) { this.stats.cacheHits++; return cached; }

    const plan = planRun(this.index, pos, this.prefetch);
    const wanted = new Set(plan.wanted);
    const run = this.samples.slice(plan.from, plan.to + 1);
    this.stats.decodeRuns++;
    this.stats.samplesFed += run.length;

    const frames = await this.port.decode(run, (ts) => wanted.has(ts));
    if (this.disposed) { for (const f of frames) f.close(); throw new Error('FrameProvider is disposed'); }
    for (const f of frames) this.cache.set(f.timestamp, f);

    const frame = this.cache.get(cts);
    if (!frame) throw new Error(`the decoder did not produce the frame at ${cts} us`);
    return frame;
  }
}
