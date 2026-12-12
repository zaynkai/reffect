import { describe, expect, it } from 'vitest';
import { frameTime } from '../src';
import { buildSeekIndex, planRun, presentationAt, syncAtOrBefore } from '../src/media';
import { h264 } from './fixtures';

describe('seek index', async () => {
  const v = await h264();
  const index = buildSeekIndex(v.samples);

  it('maps presentation and decode order both ways', () => {
    index.order.forEach((d, p) => expect(index.rank[d]).toBe(p));
    const ctsInOrder = index.order.map((d) => v.samples[d]!.cts);
    expect(ctsInOrder).toEqual([...ctsInOrder].sort((a, b) => a - b));
  });

  it('presentationAt returns the last frame at or before t, clamped at both ends', () => {
    expect(presentationAt(index, -1_000_000)).toBe(0);
    expect(presentationAt(index, 0)).toBe(0);
    expect(presentationAt(index, frameTime(10, 30))).toBe(10);
    expect(presentationAt(index, frameTime(10, 30) + 1)).toBe(10);
    expect(presentationAt(index, frameTime(11, 30) - 1)).toBe(10);
    expect(presentationAt(index, 99_000_000)).toBe(89);
  });

  it('syncAtOrBefore picks the closest earlier key frame', () => {
    expect([0, 1, 29, 30, 31, 59, 60, 89].map((d) => syncAtOrBefore(index, d))).toEqual([0, 0, 0, 30, 30, 30, 60, 60]);
  });

  it('plans a run that starts on a key frame and covers every wanted frame', () => {
    for (const prefetch of [0, 1, 4, 8]) {
      for (let pos = 0; pos < 90; pos++) {
        const plan = planRun(index, pos, prefetch);
        expect(v.samples[plan.from]!.isSync).toBe(true);
        const last = Math.min(pos + prefetch, 89);
        expect(plan.wanted).toHaveLength(last - pos + 1);
        for (let p = pos; p <= last; p++) {
          const d = index.order[p]!;
          expect(d).toBeGreaterThanOrEqual(plan.from);
          expect(d).toBeLessThanOrEqual(plan.to);
        }
      }
    }
  });

  it('decodes from the GOP start for a random seek, and no further than needed', () => {
    const plan = planRun(index, 75, 0);
    expect(plan.from).toBe(60);
    expect(plan.to).toBe(index.order[75]);
    expect(plan.wanted).toEqual([frameTime(75, 30)]);
  });

  it('starts at an earlier key frame when the prefetch window needs the previous GOP', () => {
    // frame 28 sits in the first GOP; its prefetch window reaches the second GOP
    const plan = planRun(index, 28, 8);
    expect(plan.from).toBe(0);
    expect(plan.to).toBeGreaterThanOrEqual(36);
  });
});
