import type { Us } from '../core/time';
import type { SampleInfo } from './types';

/** Lookup tables for random access into a video's samples. Built once per media. */
export interface SeekIndex {
  readonly samples: readonly SampleInfo[];
  /** order[p] = decode index of the p-th frame in presentation order. */
  readonly order: readonly number[];
  /** rank[d] = presentation position of the frame with decode index d. */
  readonly rank: readonly number[];
  /** Decode indices of key frames, ascending. */
  readonly syncs: readonly number[];
}

export function buildSeekIndex(samples: readonly SampleInfo[]): SeekIndex {
  const order = samples.map((_, i) => i).sort((a, b) => samples[a]!.cts - samples[b]!.cts || a - b);
  const rank = new Array<number>(samples.length);
  order.forEach((decodeIndex, p) => { rank[decodeIndex] = p; });
  const syncs = samples.flatMap((s, i) => (s.isSync ? [i] : []));
  return { samples, order, rank, syncs };
}

/** Presentation position of the frame shown at time t: the last frame with cts <= t (clamped). */
export function presentationAt(index: SeekIndex, t: Us): number {
  let lo = 0;
  let hi = index.order.length - 1;
  if (hi < 0) return 0;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (index.samples[index.order[mid]!]!.cts <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Greatest key frame at or before a decode index. */
export function syncAtOrBefore(index: SeekIndex, decodeIndex: number): number {
  let lo = 0;
  let hi = index.syncs.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (index.syncs[mid]! <= decodeIndex) { best = index.syncs[mid]!; lo = mid + 1; }
    else hi = mid - 1;
  }
  return best;
}

export interface RunPlan {
  /** First decode index to feed (a key frame). */
  from: number;
  /** Last decode index to feed (inclusive). */
  to: number;
  /** Timestamps of the frames worth keeping: the target and the next `prefetch` frames. */
  wanted: Us[];
}

/**
 * What to decode so that the frame at presentation position `pos` (plus the next `prefetch`
 * frames) can be produced. Decoding starts at a key frame and runs forward in decode order.
 */
export function planRun(index: SeekIndex, pos: number, prefetch: number): RunPlan {
  const last = Math.min(pos + prefetch, index.order.length - 1);
  let minDecode = Infinity;
  let maxDecode = -Infinity;
  const wanted: Us[] = [];
  for (let p = pos; p <= last; p++) {
    const d = index.order[p]!;
    minDecode = Math.min(minDecode, d);
    maxDecode = Math.max(maxDecode, d);
    wanted.push(index.samples[d]!.cts);
  }
  return { from: syncAtOrBefore(index, minDecode), to: maxDecode, wanted };
}
